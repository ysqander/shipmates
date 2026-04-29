import { Hono } from "hono";
import { countParticipants, createEvent, createSession, getEvent, getEventsForOrganizer, getSession, updateEventSetup } from "../db/repository";
import { normalizeChannelName, parseList } from "../matching/format";
import type { Env, OrganizerSession } from "../types";
import { clearStateCookie, parseCookies, secureCookiesForUrl, sessionCookie, stateCookie } from "./cookies";
import { csrfToken, verifyCsrfToken } from "./csrf";
import { aboutPage, dashboardPage, eventFormPage, homePage } from "./html";
import { discordInstallUrl, discordJson, exchangeCode, manageableGuilds, type DiscordGuild, type DiscordUser } from "./oauth";

type HonoEnv = { Bindings: Env; Variables: { session: OrganizerSession | null } };

function html(body: string, status = 200, headers: HeadersInit = {}): Response {
  return new Response(body, {
    status,
    headers: { ...securityHeaders(), "Content-Type": "text/html; charset=utf-8", ...headers }
  });
}

function securityHeaders(): HeadersInit {
  return {
    "Content-Security-Policy":
      "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'none'; style-src 'self'; img-src 'self' data:",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff"
  };
}

function redirect(location: string, headers: HeadersInit = {}): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Location", location);
  return new Response(null, { status: 303, headers: responseHeaders });
}

async function currentSession(env: Env, cookieHeader: string | null): Promise<OrganizerSession | null> {
  const sessionId = parseCookies(cookieHeader).shipmates_session;
  return getSession(env.DB, sessionId);
}

function formText(form: FormData, key: string, fallback = "", maxLength = 200): string {
  return String(form.get(key) || fallback).trim().slice(0, maxLength);
}

function formList(form: FormData, key: string): string[] {
  return parseList(String(form.get(key) || ""))
    .map((value) => value.slice(0, 50))
    .slice(0, 20);
}

async function validCsrf(env: Env, session: OrganizerSession, form: FormData): Promise<boolean> {
  return verifyCsrfToken(env.COOKIE_SECRET, session.sessionId, String(form.get("csrf_token") || ""));
}

export function webRoutes(): Hono<HonoEnv> {
  const app = new Hono<HonoEnv>();

  app.use("*", async (c, next) => {
    c.set("session", await currentSession(c.env, c.req.header("cookie") || null));
    await next();
  });

  app.get("/", async (c) => {
    const session = c.get("session");
    const events = session ? await getEventsForOrganizer(c.env.DB, session.organizerDiscordUserId) : [];
    return html(homePage(session, events, Boolean(c.env.DISCORD_CLIENT_ID)));
  });

  app.get("/about", (c) => html(aboutPage(c.get("session"))));

  app.get("/auth/discord", (c) => {
    if (!c.env.DISCORD_CLIENT_ID) return c.text("DISCORD_CLIENT_ID is not configured", 500);
    const state = crypto.randomUUID();
    const params = new URLSearchParams({
      client_id: c.env.DISCORD_CLIENT_ID,
      redirect_uri: c.env.DISCORD_REDIRECT_URI,
      response_type: "code",
      scope: "identify guilds",
      state
    });
    return redirect(`https://discord.com/oauth2/authorize?${params.toString()}`, {
      "Set-Cookie": stateCookie(state, secureCookiesForUrl(c.req.url))
    });
  });

  app.get("/auth/discord/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state");
    const cookies = parseCookies(c.req.header("cookie") || null);
    if (!code || !state || state !== cookies.shipmates_oauth_state) return c.text("Invalid OAuth state", 400);
    const accessToken = await exchangeCode(c.env, code);
    const user = await discordJson<DiscordUser>("/users/@me", accessToken);
    const guilds = manageableGuilds(await discordJson<DiscordGuild[]>("/users/@me/guilds", accessToken));
    const sessionId = await createSession(c.env.DB, {
      organizerDiscordUserId: user.id,
      organizerUsername: user.username || "Organizer",
      manageableGuilds: guilds
    });
    const response = redirect("/events/new");
    const secure = secureCookiesForUrl(c.req.url);
    response.headers.append("Set-Cookie", sessionCookie(sessionId, secure));
    response.headers.append("Set-Cookie", clearStateCookie(secure));
    return response;
  });

  app.get("/events/new", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    return html(eventFormPage(session, await csrfToken(c.env.COOKIE_SECRET, session.sessionId)));
  });

  app.post("/events", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    const form = await c.req.formData();
    if (!(await validCsrf(c.env, session, form))) return c.text("Invalid CSRF token", 403);
    const guildId = formText(form, "guild_id", "", 32);
    const guild = session.manageableGuilds.find((item) => item.id === guildId);
    if (!guild) return c.text("Choose a Discord server you can manage", 400);
    const eventId = await createEvent(c.env.DB, {
      organizerDiscordUserId: session.organizerDiscordUserId,
      guildId: guild.id,
      guildName: guild.name,
      eventName: formText(form, "event_name", "", 120),
      eventFormat: normalizeEventFormat(formText(form, "event_format", "online", 20)),
      startDate: formText(form, "start_date", "", 20),
      endDate: formText(form, "end_date", "", 20),
      timezone: formText(form, "timezone", "UTC", 80) || "UTC",
      matchingChannelId: formText(form, "matching_channel_id", "", 32),
      matchingChannelName: normalizeChannelName(formText(form, "matching_channel_name", "matchmaking", 80)),
      signupOpen: form.get("signup_open") === "on",
      tracks: formList(form, "tracks")
    });
    return redirect(`/events/${eventId}`);
  });

  app.post("/events/:eventId/settings", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    const event = await getEvent(c.env.DB, c.req.param("eventId"));
    if (!event || event.organizerDiscordUserId !== session.organizerDiscordUserId) return c.text("Event not found", 404);
    const form = await c.req.formData();
    if (!(await validCsrf(c.env, session, form))) return c.text("Invalid CSRF token", 403);
    await updateEventSetup(c.env.DB, event.eventId, {
      matchingChannelName: normalizeChannelName(formText(form, "matching_channel_name", event.matchingChannelName, 80)),
      matchingChannelId: formText(form, "matching_channel_id", "", 32),
      signupOpen: form.get("signup_open") === "on",
      tracks: formList(form, "tracks")
    });
    return redirect(`/events/${event.eventId}`);
  });

  app.get("/events/:eventId", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    const event = await getEvent(c.env.DB, c.req.param("eventId"));
    if (!event || event.organizerDiscordUserId !== session.organizerDiscordUserId) return c.text("Event not found", 404);
    const count = await countParticipants(c.env.DB, event.eventId);
    return html(dashboardPage(session, event, count, discordInstallUrl(c.env, event.guildId), await csrfToken(c.env.COOKIE_SECRET, session.sessionId)));
  });

  return app;
}

function normalizeEventFormat(value: string): "online" | "in_person" | "hybrid" {
  return value === "in_person" || value === "hybrid" ? value : "online";
}
