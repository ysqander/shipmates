import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import { createEvent, getDraft } from "../src/db/repository";
import { handleDiscordInteraction } from "../src/discord/interactions";
import { verifyDiscordRequest } from "../src/discord/verify";
import { TestD1Database } from "./d1";

function env() {
  return {
    DB: new TestD1Database() as unknown as D1Database,
    ASSETS: { fetch: () => new Response("asset") },
    DISCORD_APPLICATION_ID: "app-1",
    DISCORD_PUBLIC_KEY: "public-key",
    DISCORD_CLIENT_ID: "client-1",
    DISCORD_CLIENT_SECRET: "secret-1",
    DISCORD_REDIRECT_URI: "http://127.0.0.1:8787/auth/discord/callback",
    COOKIE_SECRET: "test"
  };
}

describe("Discord interactions", () => {
  it("verifies Ed25519 request signatures", () => {
    const keypair = nacl.sign.keyPair();
    const body = JSON.stringify({ type: 1 });
    const timestamp = "123";
    const message = new TextEncoder().encode(`${timestamp}${body}`);
    const signature = Buffer.from(nacl.sign.detached(message, keypair.secretKey)).toString("hex");
    const publicKey = Buffer.from(keypair.publicKey).toString("hex");

    expect(verifyDiscordRequest(body, signature, timestamp, publicKey)).toBe(true);
    expect(verifyDiscordRequest(body, signature, "124", publicKey)).toBe(false);
  });

  it("responds to Discord ping without database access", async () => {
    const response = await handleDiscordInteraction({} as never, { type: 1 });

    expect(response).toEqual({ type: 1 });
  });

  it("persists visible select defaults when continuing signup", async () => {
    const bindings = env();
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
      eventName: "Event",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });

    await handleDiscordInteraction(bindings as never, {
      type: 5,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: {
        custom_id: "signup_profile",
        components: [
          { components: [{ custom_id: "name", value: "Avery" }] },
          { components: [{ custom_id: "strongest_skills", value: "python" }] },
          { components: [{ custom_id: "can_ship", value: "api" }] },
          { components: [{ custom_id: "bad_fit_team_description", value: "" }] }
        ]
      }
    });
    await handleDiscordInteraction(bindings as never, {
      type: 3,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: { custom_id: "signup_to_goal" }
    });
    await handleDiscordInteraction(bindings as never, {
      type: 3,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: { custom_id: "signup_to_details" }
    });

    const draft = await getDraft(bindings.DB, eventId, "user-1");
    expect(draft?.desired_role).toBe("backend");
    expect(draft?.teammates_wanted).toEqual(["frontend"]);
    expect(draft?.track_interests).toEqual(["ai"]);
    expect(draft?.goal_for_event).toBe("win");
    expect(draft?.intensity_level).toBe("intense");
  });
});
