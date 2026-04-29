import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import { createEvent, getDraft, getEvent, saveDraft, upsertParticipant } from "../src/db/repository";
import { handleDiscordInteraction } from "../src/discord/interactions";
import { verifyDiscordRequest } from "../src/discord/verify";
import type { Participant } from "../src/types";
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

function participant(eventId: string, participantId: string, userId: string, name: string, capability: string): Participant {
  return {
    participant_id: participantId,
    event_id: eventId,
    discord_user_id: userId,
    name,
    team_status: "looking",
    track_interests: ["ai"],
    desired_role: capability,
    roles_to_avoid: [],
    strongest_skills: [`${capability} shipping`],
    can_ship: ["working demo"],
    previous_builds: [`built a ${capability} demo before`],
    domain_expertise: "developer tools",
    goal_for_event: "win",
    intensity_level: "intense",
    ai_workflow: "ai_native_prototyper",
    preferred_work_style: {
      speed_vs_quality: "balanced",
      decision_style: "consensus",
      communication_style: "frequent_sync"
    },
    availability: { full_event: true, hours_available: 24 },
    teammates_wanted: ["systems_api_integrator", "data_eval_builder", "growth_story_pitch"],
    bad_fit_team_description: "",
    proof_links: [{ url: `https://example.com/${participantId}`, type: "other", summary: "participant supplied proof link" }],
    profile_confidence: "medium"
  };
}

describe("Discord interactions", () => {
  it("verifies Ed25519 request signatures", () => {
    const keypair = nacl.sign.keyPair();
    const body = JSON.stringify({ type: 1 });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const message = new TextEncoder().encode(`${timestamp}${body}`);
    const signature = Buffer.from(nacl.sign.detached(message, keypair.secretKey)).toString("hex");
    const publicKey = Buffer.from(keypair.publicKey).toString("hex");

    expect(verifyDiscordRequest(body, signature, timestamp, publicKey)).toBe(true);
    expect(verifyDiscordRequest(body, signature, String(Number(timestamp) + 1), publicKey)).toBe(false);
    expect(verifyDiscordRequest(body, signature, timestamp, publicKey, Number(timestamp) + 600)).toBe(false);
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
      eventFormat: "online",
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
          { components: [{ custom_id: "previous_builds", value: "Built an AI API demo" }] },
          { components: [{ custom_id: "can_ship", value: "api" }] },
          { components: [{ custom_id: "domain_expertise", value: "developer tools" }] },
          { components: [{ custom_id: "proof_links", value: "https://example.com/avery" }] }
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
    expect(draft?.desired_role).toBe("ai_product_builder");
    expect(draft?.teammates_wanted).toEqual(["systems_api_integrator"]);
    expect(draft?.track_interests).toEqual(["ai"]);
    expect(draft?.goal_for_event).toBe("win");
    expect(draft?.intensity_level).toBe("intense");
    expect(draft?.proof_links).toEqual([{ url: "https://example.com/avery", type: "other", summary: "participant supplied proof link" }]);
  });

  it("asks online collaboration questions only for online events", async () => {
    const bindings = env();
    await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-online",
      guildName: "Guild",
      eventName: "Online Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });

    const onlineResponse = await handleDiscordInteraction(bindings as never, {
      type: 3,
      guild_id: "guild-online",
      member: { user: { id: "user-1" } },
      data: { custom_id: "signup_to_details" }
    });

    expect((onlineResponse as any).data.content).toContain("online collaboration");
    expect(JSON.stringify((onlineResponse as any).data.components)).toContain("signup_to_review");

    await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-in-person",
      guildName: "Guild",
      eventName: "In Person Event",
      eventFormat: "in_person",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });

    const inPersonResponse = await handleDiscordInteraction(bindings as never, {
      type: 3,
      guild_id: "guild-in-person",
      member: { user: { id: "user-2" } },
      data: { custom_id: "signup_to_details" }
    });

    expect((inPersonResponse as any).data.content).toContain("Review your profile");
    expect(JSON.stringify((inPersonResponse as any).data.components)).toContain("signup_confirm");
  });

  it("rejects invalid work example links", async () => {
    const bindings = env();
    await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });

    const badLink = await handleDiscordInteraction(bindings as never, {
      type: 5,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: {
        custom_id: "signup_profile",
        components: [
          { components: [{ custom_id: "name", value: "Avery" }] },
          { components: [{ custom_id: "previous_builds", value: "Built an AI API demo" }] },
          { components: [{ custom_id: "can_ship", value: "api" }] },
          { components: [{ custom_id: "domain_expertise", value: "developer tools" }] },
          { components: [{ custom_id: "proof_links", value: "not-a-url" }] }
        ]
      }
    });
    expect((badLink as any).data.content).toContain("valid http or https URLs");

  });

  it("binds and enforces the dedicated matchmaking channel", async () => {
    const bindings = env();
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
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

    const wrongChannel = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      channel_id: "111111111111111111",
      channel: { id: "111111111111111111", name: "general" },
      member: { user: { id: "user-1" } },
      data: { name: "event_status" }
    });
    expect((wrongChannel as any).data.content).toContain("Use Shipmates in #matchmaking");

    const bound = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      channel_id: "222222222222222222",
      channel: { id: "222222222222222222", name: "matchmaking" },
      member: { user: { id: "user-1" } },
      data: { name: "event_status" }
    });
    expect((bound as any).data.content).toContain("<#222222222222222222>");
    expect((await getEvent(bindings.DB, eventId))?.matchingChannelId).toBe("222222222222222222");

    const afterBindWrongChannel = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      channel_id: "333333333333333333",
      channel: { id: "333333333333333333", name: "matchmaking" },
      member: { user: { id: "user-1" } },
      data: { name: "profile" }
    });
    expect((afterBindWrongChannel as any).data.content).toContain("<#222222222222222222>");
  });

  it("preserves existing profile choices when editing signup", async () => {
    const bindings = env();
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });
    await upsertParticipant(bindings.DB, {
      participant_id: "part-1",
      event_id: eventId,
      discord_user_id: "user-1",
      name: "Existing",
      team_status: "looking",
      track_interests: ["ai"],
      desired_role: "ai_product_builder",
      roles_to_avoid: ["hardware_edge"],
      strongest_skills: ["research"],
      can_ship: ["scope"],
      previous_builds: ["built a planning assistant"],
      domain_expertise: "developer tools",
      goal_for_event: "portfolio",
      intensity_level: "moderate",
      ai_workflow: "ai_code_reviewer",
      preferred_work_style: {
        speed_vs_quality: "careful",
        decision_style: "leader",
        communication_style: "async"
      },
      availability: { full_event: false, hours_available: 10, timezone: "Europe/Berlin", working_hours: "evening" },
      teammates_wanted: ["systems_api_integrator"],
      bad_fit_team_description: "",
      proof_links: [],
      profile_confidence: "medium"
    });

    await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: { name: "signup" }
    });
    await handleDiscordInteraction(bindings as never, {
      type: 5,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: {
        custom_id: "signup_profile",
        components: [
          { components: [{ custom_id: "name", value: "Updated" }] },
          { components: [{ custom_id: "previous_builds", value: "Built a research planning assistant" }] },
          { components: [{ custom_id: "can_ship", value: "scope, pitch" }] },
          { components: [{ custom_id: "domain_expertise", value: "developer tools" }] },
          { components: [{ custom_id: "proof_links", value: "https://example.com/updated" }] }
        ]
      }
    });

    const draft = await getDraft(bindings.DB, eventId, "user-1");
    expect(draft?.desired_role).toBe("ai_product_builder");
    expect(draft?.goal_for_event).toBe("portfolio");
    expect(draft?.teammates_wanted).toEqual(["systems_api_integrator"]);
    expect(draft?.preferred_work_style?.communication_style).toBe("async");
  });

  it("keeps active signup draft when rerunning signup", async () => {
    const bindings = env();
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });
    await upsertParticipant(bindings.DB, {
      participant_id: "part-1",
      event_id: eventId,
      discord_user_id: "user-1",
      name: "Existing",
      team_status: "looking",
      track_interests: ["ai"],
      desired_role: "ai_product_builder",
      roles_to_avoid: [],
      strongest_skills: ["research"],
      can_ship: ["scope"],
      previous_builds: ["built a planning assistant"],
      domain_expertise: "developer tools",
      goal_for_event: "portfolio",
      intensity_level: "moderate",
      ai_workflow: "ai_code_reviewer",
      preferred_work_style: {
        speed_vs_quality: "careful",
        decision_style: "leader",
        communication_style: "async"
      },
      availability: { full_event: false, hours_available: 10, timezone: "Europe/Berlin", working_hours: "evening" },
      teammates_wanted: ["systems_api_integrator"],
      bad_fit_team_description: "",
      proof_links: [],
      profile_confidence: "medium"
    });
    await saveDraft(bindings.DB, eventId, "user-1", {
      name: "Draft name",
      desired_role: "ux_prototype_builder",
      teammates_wanted: ["systems_api_integrator"],
      preferred_work_style: {
        speed_vs_quality: "fast",
        decision_style: "solo",
        communication_style: "async"
      }
    });

    await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "user-1" } },
      data: { name: "signup" }
    });

    const draft = await getDraft(bindings.DB, eventId, "user-1");
    expect(draft?.name).toBe("Draft name");
    expect(draft?.desired_role).toBe("ux_prototype_builder");
    expect(draft?.teammates_wanted).toEqual(["systems_api_integrator"]);
    expect(draft?.preferred_work_style?.speed_vs_quality).toBe("fast");
  });

  it("publishes matching rounds before participants can read matches", async () => {
    const bindings = env();
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });
    await upsertParticipant(bindings.DB, participant(eventId, "p1", "100000000000000001", "Avery", "ai_product_builder"));
    await upsertParticipant(bindings.DB, participant(eventId, "p2", "100000000000000002", "Maya", "systems_api_integrator"));
    await upsertParticipant(bindings.DB, participant(eventId, "p3", "100000000000000003", "Noah", "growth_story_pitch"));
    await upsertParticipant(bindings.DB, participant(eventId, "p4", "100000000000000004", "Rin", "data_eval_builder"));

    const beforeRound = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "100000000000000001" } },
      data: { name: "matches" }
    });
    expect((beforeRound as any).data.content).toContain("No published matching round yet");

    const preview = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "org" } },
      data: { name: "matching_round", options: [{ name: "preview", type: 1 }] }
    });
    expect((preview as any).data.content).toContain("Participants: `4`");

    const publish = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "org" } },
      data: { name: "matching_round", options: [{ name: "publish", type: 1 }] }
    });
    expect((publish as any).data.content).toContain("Published matching round");

    const afterRound = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "100000000000000001" } },
      data: { name: "matches" }
    });
    expect((afterRound as any).data.content).toContain("Latest matching round");
    expect((afterRound as any).data.content).toContain("Balanced team suggestions");
    expect((afterRound as any).data.content).toContain("<@100000000000000002>");
    expect((afterRound as any).data.allowed_mentions).toEqual({ parse: [] });

    const status = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "org" } },
      data: { name: "matching_round", options: [{ name: "status", type: 1 }] }
    });
    expect((status as any).data.content).toContain("Latest matching round");
  });

  it("restricts matching round commands to organizers and server managers", async () => {
    const bindings = env();
    const eventId = await createEvent(bindings.DB, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild",
      eventName: "Event",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });
    await upsertParticipant(bindings.DB, participant(eventId, "p1", "100000000000000001", "Avery", "ai_product_builder"));
    await upsertParticipant(bindings.DB, participant(eventId, "p2", "100000000000000002", "Maya", "systems_api_integrator"));
    await upsertParticipant(bindings.DB, participant(eventId, "p3", "100000000000000003", "Noah", "growth_story_pitch"));

    const participantAttempt = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "100000000000000001" }, permissions: "0" },
      data: { name: "matching_round", options: [{ name: "publish", type: 1 }] }
    });
    expect((participantAttempt as any).data.content).toContain("Only the event organizer");

    const managerAttempt = await handleDiscordInteraction(bindings as never, {
      type: 2,
      guild_id: "guild-1",
      member: { user: { id: "manager" }, permissions: "32" },
      data: { name: "matching_round", options: [{ name: "publish", type: 1 }] }
    });
    expect((managerAttempt as any).data.content).toContain("Published matching round");
  });
});
