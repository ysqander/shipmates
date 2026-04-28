from __future__ import annotations

import urllib.parse

from fastapi.testclient import TestClient

import web_app


def test_discord_oauth_callback_stores_user_and_guilds(monkeypatch):
    monkeypatch.setenv("DISCORD_CLIENT_ID", "client-1")
    monkeypatch.setenv("DISCORD_CLIENT_SECRET", "secret-1")
    monkeypatch.setattr(web_app, "init_db", lambda: None)
    monkeypatch.setattr(web_app, "_post_discord_token", lambda code: {"access_token": "token-1"})

    def fake_get(path: str, access_token: str):
        if path == "/users/@me":
            return {"id": "org-1", "username": "Organizer"}
        if path == "/users/@me/guilds":
            return [
                {"id": "guild-1", "name": "Managed", "owner": False, "permissions": str(web_app.MANAGE_GUILD_PERMISSION)},
                {"id": "guild-2", "name": "Readonly", "owner": False, "permissions": "0"},
            ]
        raise AssertionError(path)

    monkeypatch.setattr(web_app, "_get_discord_json", fake_get)

    with TestClient(web_app.app) as client:
        auth_response = client.get("/auth/discord", follow_redirects=False)
        location = auth_response.headers["location"]
        state = urllib.parse.parse_qs(urllib.parse.urlparse(location).query)["state"][0]

        callback = client.get(
            f"/auth/discord/callback?code=abc&state={state}",
            follow_redirects=False,
        )
        form = client.get("/events/new")

    assert callback.status_code == 303
    assert form.status_code == 200
    assert "Managed" in form.text
    assert "Readonly" not in form.text


def test_event_creation_generates_dashboard_and_invite(monkeypatch):
    monkeypatch.setenv("DISCORD_CLIENT_ID", "client-1")
    monkeypatch.setattr(web_app, "init_db", lambda: None)
    saved_events = {}

    def fake_upsert_event(payload):
        saved_events[payload["event_id"]] = payload

    monkeypatch.setattr(web_app, "upsert_event", fake_upsert_event)
    monkeypatch.setattr(web_app, "fetch_event", lambda event_id: saved_events.get(event_id))
    monkeypatch.setattr(web_app, "count_participants", lambda event_id: 3)

    with TestClient(web_app.app) as client:
        auth_response = client.get("/auth/discord", follow_redirects=False)
        state = urllib.parse.parse_qs(urllib.parse.urlparse(auth_response.headers["location"]).query)["state"][0]
        monkeypatch.setattr(web_app, "_post_discord_token", lambda code: {"access_token": "token-1"})
        monkeypatch.setattr(
            web_app,
            "_get_discord_json",
            lambda path, token: {"id": "org-1", "username": "Organizer"}
            if path == "/users/@me"
            else [{"id": "guild-1", "name": "Managed", "owner": True, "permissions": "0"}],
        )
        client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)
        create_response = client.post(
            "/events",
            data={
                "event_name": "Demo Hackathon",
                "guild_id": "guild-1",
                "tracks": "ai, developer_tools",
                "matching_channel_id": "123",
                "signup_open": "on",
            },
            follow_redirects=False,
        )
        dashboard = client.get(create_response.headers["location"])

    assert create_response.status_code == 303
    assert "Demo Hackathon" in dashboard.text
    assert "Participants" in dashboard.text
    assert "client_id=client-1" in dashboard.text
