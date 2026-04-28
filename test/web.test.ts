import { describe, expect, it, vi } from "vitest";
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

describe("web routes", () => {
  it("renders the organizer entry page", async () => {
    const response = await app.request("/", {}, env());
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).toContain("Shipmates");
    expect(text).toContain("Continue with Discord");
    expect(text).toContain('href="/styles.css"');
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
    expect(text).not.toContain("Readonly");
    vi.unstubAllGlobals();
  });
});
