from __future__ import annotations

import json
import os
import secrets
import urllib.parse
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.middleware.sessions import SessionMiddleware

from bot.db import count_participants, fetch_event, fetch_events_for_organizer, init_db, upsert_event

BASE_DIR = Path(__file__).resolve().parent
DISCORD_API = "https://discord.com/api/v10"
MANAGE_GUILD_PERMISSION = 0x20


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


app = FastAPI(title="Shipmates Organizer", lifespan=lifespan)
app.add_middleware(
    SessionMiddleware,
    secret_key=os.environ.get("SESSION_SECRET", "dev-session-secret-change-me"),
    same_site="lax",
)
app.mount("/static", StaticFiles(directory=BASE_DIR / "web" / "static"), name="static")
templates = Jinja2Templates(directory=BASE_DIR / "web" / "templates")


def _discord_client_id() -> str:
    return os.environ.get("DISCORD_CLIENT_ID", "")


def _redirect_uri() -> str:
    return os.environ.get("DISCORD_REDIRECT_URI", "http://127.0.0.1:8000/auth/discord/callback")


def _require_session_user(request: Request) -> dict[str, Any]:
    user = request.session.get("discord_user")
    if not user:
        raise HTTPException(status_code=401, detail="Organizer login required")
    return user


def _post_discord_token(code: str) -> dict[str, Any]:
    client_id = _discord_client_id()
    client_secret = os.environ.get("DISCORD_CLIENT_SECRET", "")
    if not client_id or not client_secret:
        raise HTTPException(status_code=500, detail="Discord OAuth env vars are not configured")

    body = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": _redirect_uri(),
        }
    ).encode()
    request = urllib.request.Request(
        f"{DISCORD_API}/oauth2/token",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode())


def _get_discord_json(path: str, access_token: str) -> Any:
    request = urllib.request.Request(
        f"{DISCORD_API}{path}",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode())


def _manageable_guilds(guilds: list[dict[str, Any]]) -> list[dict[str, str]]:
    manageable = []
    for guild in guilds:
        permissions = int(guild.get("permissions") or 0)
        if guild.get("owner") or permissions & MANAGE_GUILD_PERMISSION:
            manageable.append({"id": str(guild["id"]), "name": guild.get("name", "Unnamed server")})
    return manageable


def _invite_url(guild_id: str) -> str:
    client_id = _discord_client_id()
    params = {
        "client_id": client_id,
        "permissions": "2147485696",
        "scope": "bot applications.commands",
        "guild_id": guild_id,
        "disable_guild_select": "true",
    }
    return f"https://discord.com/oauth2/authorize?{urllib.parse.urlencode(params)}"


@app.get("/")
def home(request: Request):
    user = request.session.get("discord_user")
    events = fetch_events_for_organizer(user["id"]) if user else []
    return templates.TemplateResponse(
        request,
        "index.html",
        {
            "request": request,
            "user": user,
            "events": events,
            "client_id_configured": bool(_discord_client_id()),
        },
    )


@app.get("/auth/discord")
def auth_discord(request: Request):
    client_id = _discord_client_id()
    if not client_id:
        raise HTTPException(status_code=500, detail="DISCORD_CLIENT_ID is not configured")
    state = secrets.token_urlsafe(24)
    request.session["oauth_state"] = state
    params = {
        "client_id": client_id,
        "redirect_uri": _redirect_uri(),
        "response_type": "code",
        "scope": "identify guilds",
        "state": state,
    }
    return RedirectResponse(f"https://discord.com/oauth2/authorize?{urllib.parse.urlencode(params)}")


@app.get("/auth/discord/callback")
def auth_discord_callback(request: Request, code: str, state: str):
    if state != request.session.get("oauth_state"):
        raise HTTPException(status_code=400, detail="Invalid OAuth state")
    token = _post_discord_token(code)
    access_token = token["access_token"]
    user = _get_discord_json("/users/@me", access_token)
    guilds = _manageable_guilds(_get_discord_json("/users/@me/guilds", access_token))
    request.session["discord_user"] = {"id": str(user["id"]), "username": user.get("username", "Organizer")}
    request.session["guilds"] = guilds
    request.session.pop("oauth_state", None)
    return RedirectResponse("/events/new", status_code=303)


@app.get("/events/new")
def new_event(request: Request):
    user = _require_session_user(request)
    return templates.TemplateResponse(
        request,
        "event_form.html",
        {
            "request": request,
            "user": user,
            "guilds": request.session.get("guilds", []),
            "event": None,
            "action": "/events",
        },
    )


@app.post("/events")
def create_event(
    request: Request,
    event_name: str = Form(...),
    guild_id: str = Form(...),
    start_date: str = Form(""),
    end_date: str = Form(""),
    timezone: str = Form("UTC"),
    tracks: str = Form(""),
    matching_channel_id: str = Form(""),
    signup_open: str | None = Form(None),
):
    user = _require_session_user(request)
    guilds = request.session.get("guilds", [])
    guild = next((g for g in guilds if str(g["id"]) == str(guild_id)), None)
    if not guild:
        raise HTTPException(status_code=400, detail="Choose a Discord server you can manage")

    event_id = f"evt_{secrets.token_urlsafe(10)}"
    upsert_event(
        {
            "event_id": event_id,
            "organizer_discord_user_id": user["id"],
            "guild_id": guild["id"],
            "guild_name": guild["name"],
            "event_name": event_name.strip(),
            "start_date": start_date,
            "end_date": end_date,
            "timezone": timezone.strip() or "UTC",
            "tracks": [track.strip() for track in tracks.split(",") if track.strip()],
            "matching_channel_id": matching_channel_id.strip(),
            "signup_open": signup_open == "on",
        }
    )
    return RedirectResponse(f"/events/{event_id}", status_code=303)


@app.get("/events/{event_id}")
def event_dashboard(request: Request, event_id: str):
    user = _require_session_user(request)
    event = fetch_event(event_id)
    if not event or event["organizer_discord_user_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Event not found")
    return templates.TemplateResponse(
        request,
        "event_dashboard.html",
        {
            "request": request,
            "user": user,
            "event": event,
            "participant_count": count_participants(event_id),
            "invite_url": _invite_url(event["guild_id"]),
        },
    )
