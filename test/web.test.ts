import { describe, expect, it, vi } from "vitest";
import { createEvent, createSession, getEvent } from "../src/db/repository";
import app from "../src/index";
import { TestD1Database } from "./d1";

function env() {
  return {
    DB: new TestD1Database() as unknown as D1Database,
    ASSETS: { fetch: (request: Request) => new Response(new URL(request.url).pathname === "/styles.css" ? "css" : "missing", { status: new URL(request.url).pathname === "/styles.css" ? 200 : 404 }) },
    DISCORD_APPLICATION_ID: "app-1",
    DISCORD_PUBLIC_KEY: "public-key",
    DISCORD_CLIENT_ID: "client-1",
    DISCORD_CLIENT_SECRET: "secret-1",
    DISCORD_REDIRECT_URI: "http://127.0.0.1:8787/auth/discord/callback",
    COOKIE_SECRET: "test"
  };
}

function extractCsrf(html: string): string {
  const match = html.match(/name="csrf_token" value="([^"]+)"/);
  if (!match) throw new Error("Missing CSRF token");
  return match[1];
}

describe("web routes", () => {
  it("renders the organizer entry page", async () => {
    const response = await app.request("/", {}, env());
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).toContain("Shipmates");
    expect(text).toContain("Continue with Discord");
    expect(text).toContain('href="/styles.css"');
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("serves the stylesheet from the Workers assets root", async () => {
    const response = await app.request("/styles.css", {}, env());

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("css");
  });

  it("validates OAuth state and creates an organizer session", async () => {
    const bindings = env();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/oauth2/token")) return Response.json({ access_token: "token-1" });
        if (url.endsWith("/users/@me")) return Response.json({ id: "org-1", username: "Organizer" });
        if (url.endsWith("/users/@me/guilds")) {
          return Response.json([
            { id: "guild-1", name: "Managed", owner: false, permissions: "32" },
            { id: "guild-2", name: "Readonly", owner: false, permissions: "0" }
          ]);
        }
        return new Response("not found", { status: 404 });
      })
    );

    const start = await app.request("/auth/discord", {}, bindings);
    const state = new URL(start.headers.get("location") || "").searchParams.get("state");
    const cookie = start.headers.get("set-cookie") || "";
    const callback = await app.request(`/auth/discord/callback?code=abc&state=${state}`, {
      headers: { cookie }
    }, bindings);
    const sessionCookie = callback.headers.get("set-cookie") || "";
    const form = await app.request("/events/new", { headers: { cookie: sessionCookie } }, bindings);
    const text = await form.text();

    expect(callback.status).toBe(303);
    expect(text).toContain("Managed");
    expect(text).toContain("Event format");
    expect(text).toContain("Matchmaking channel name");
    expect(text).not.toContain("Readonly");
    vi.unstubAllGlobals();
  });

  it("marks OAuth cookies secure on HTTPS deployments", async () => {
    const response = await app.request("https://shipmates.example/auth/discord", {}, env());

    expect(response.headers.get("set-cookie")).toContain("Secure");
  });

  it("lets organizers edit matchmaking channel settings", async () => {
    const bindings = env();
    const sessionId = await createSession(bindings.DB, {
      organizerDiscordUserId: "org-1",
      organizerUsername: "Organizer",
      manageableGuilds: [{ id: "guild-1", name: "Managed" }]
    });
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org-1",
      guildId: "guild-1",
      guildName: "Managed",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      matchingChannelName: "matchmaking",
      signupOpen: true,
      tracks: ["ai"]
    });
    const dashboard = await app.request(`/events/${eventId}`, {
      headers: { cookie: `shipmates_session=${sessionId}` }
    }, bindings);
    const csrfToken = extractCsrf(await dashboard.text());

    const response = await app.request(`/events/${eventId}/settings`, {
      method: "POST",
      headers: {
        cookie: `shipmates_session=${sessionId}`,
        "content-type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        csrf_token: csrfToken,
        matching_channel_name: "Team Finder",
        matching_channel_id: "222222222222222222",
        tracks: "ai, developer_tools",
        signup_open: "on"
      })
    }, bindings);
    const event = await getEvent(bindings.DB, eventId);

    expect(response.status).toBe(303);
    expect(event?.matchingChannelName).toBe("team-finder");
    expect(event?.matchingChannelId).toBe("222222222222222222");
    expect(event?.tracks).toEqual(["ai", "developer_tools"]);
  });

  it("rejects organizer setting changes without a valid CSRF token", async () => {
    const bindings = env();
    const sessionId = await createSession(bindings.DB, {
      organizerDiscordUserId: "org-1",
      organizerUsername: "Organizer",
      manageableGuilds: [{ id: "guild-1", name: "Managed" }]
    });
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org-1",
      guildId: "guild-1",
      guildName: "Managed",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      matchingChannelName: "matchmaking",
      signupOpen: true,
      tracks: ["ai"]
    });

    const response = await app.request(`/events/${eventId}/settings`, {
      method: "POST",
      headers: {
        cookie: `shipmates_session=${sessionId}`,
        "content-type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        matching_channel_name: "Team Finder",
        matching_channel_id: "222222222222222222",
        tracks: "ai, developer_tools",
        signup_open: "on"
      })
    }, bindings);

    expect(response.status).toBe(403);
    expect((await getEvent(bindings.DB, eventId))?.matchingChannelName).toBe("matchmaking");
  });

  it("rejects oversized Discord interaction payloads before signature work", async () => {
    const response = await app.request("/discord/interactions", {
      method: "POST",
      headers: { "content-length": String(65 * 1024) },
      body: "x"
    }, env());

    expect(response.status).toBe(413);
  });
});
