import { Hono } from "hono";
import { countParticipants, createEvent, createSession, getEvent, getEventsForOrganizer, getSession, updateEventSetup } from "../db/repository";
import { normalizeChannelName, parseList } from "../matching/format";
import type { Env, OrganizerSession } from "../types";
import { clearStateCookie, parseCookies, sessionCookie, stateCookie } from "./cookies";
import { dashboardPage, eventFormPage, homePage } from "./html";
import { discordInstallUrl, discordJson, exchangeCode, manageableGuilds, type DiscordGuild, type DiscordUser } from "./oauth";

type HonoEnv = { Bindings: Env; Variables: { session: OrganizerSession | null } };

function html(body: string, status = 200, headers: HeadersInit = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers }
  });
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
    return redirect(`https://discord.com/oauth2/authorize?${params.toString()}`, { "Set-Cookie": stateCookie(state) });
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
    response.headers.append("Set-Cookie", sessionCookie(sessionId));
    response.headers.append("Set-Cookie", clearStateCookie());
    return response;
  });

  app.get("/events/new", (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    return html(eventFormPage(session));
  });

  app.post("/events", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    const form = await c.req.formData();
    const guildId = String(form.get("guild_id") || "");
    const guild = session.manageableGuilds.find((item) => item.id === guildId);
    if (!guild) return c.text("Choose a Discord server you can manage", 400);
    const eventId = await createEvent(c.env.DB, {
      organizerDiscordUserId: session.organizerDiscordUserId,
      guildId: guild.id,
      guildName: guild.name,
      eventName: String(form.get("event_name") || "").trim(),
      eventFormat: normalizeEventFormat(String(form.get("event_format") || "online")),
      startDate: String(form.get("start_date") || ""),
      endDate: String(form.get("end_date") || ""),
      timezone: String(form.get("timezone") || "UTC").trim() || "UTC",
      matchingChannelId: String(form.get("matching_channel_id") || "").trim(),
      matchingChannelName: normalizeChannelName(String(form.get("matching_channel_name") || "matchmaking")),
      signupOpen: form.get("signup_open") === "on",
      tracks: parseList(String(form.get("tracks") || ""))
    });
    return redirect(`/events/${eventId}`);
  });

  app.post("/events/:eventId/settings", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    const event = await getEvent(c.env.DB, c.req.param("eventId"));
    if (!event || event.organizerDiscordUserId !== session.organizerDiscordUserId) return c.text("Event not found", 404);
    const form = await c.req.formData();
    await updateEventSetup(c.env.DB, event.eventId, {
      matchingChannelName: normalizeChannelName(String(form.get("matching_channel_name") || event.matchingChannelName)),
      matchingChannelId: String(form.get("matching_channel_id") || "").trim(),
      signupOpen: form.get("signup_open") === "on",
      tracks: parseList(String(form.get("tracks") || ""))
    });
    return redirect(`/events/${event.eventId}`);
  });

  app.get("/events/:eventId", async (c) => {
    const session = c.get("session");
    if (!session) return redirect("/");
    const event = await getEvent(c.env.DB, c.req.param("eventId"));
    if (!event || event.organizerDiscordUserId !== session.organizerDiscordUserId) return c.text("Event not found", 404);
    const count = await countParticipants(c.env.DB, event.eventId);
    return html(dashboardPage(session, event, count, discordInstallUrl(c.env, event.guildId)));
  });

  return app;
}

function normalizeEventFormat(value: string): "online" | "in_person" | "hybrid" {
  return value === "in_person" || value === "hybrid" ? value : "online";
}
