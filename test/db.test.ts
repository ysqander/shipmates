import { describe, expect, it } from "vitest";
import { candidateParticipants, createEvent, getParticipantByDiscordUser, upsertParticipant } from "../src/db/repository";
import type { Participant } from "../src/types";
import { TestD1Database } from "./d1";

function participant(eventId: string, id: string, userId: string, role: string): Participant {
  return {
    participant_id: id,
    event_id: eventId,
    discord_user_id: userId,
    name: id,
    team_status: "looking",
    track_interests: ["ai"],
    desired_role: role,
    roles_to_avoid: [],
    strongest_skills: [role],
    can_ship: ["demo"],
    previous_builds: [`shipped ${role} demo`],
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
    teammates_wanted: role === "ai_product_builder" ? ["systems_api_integrator"] : ["ai_product_builder"],
    bad_fit_team_description: "",
    proof_links: [],
    profile_confidence: "medium"
  };
}

describe("D1 repository", () => {
  it("allows the same Discord user in different events", async () => {
    const db = new TestD1Database() as unknown as D1Database;
    const evt1 = await createEvent(db, {
      organizerDiscordUserId: "org",
      guildId: "guild-1",
      guildName: "Guild 1",
      eventName: "Event 1",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });
    const evt2 = await createEvent(db, {
      organizerDiscordUserId: "org",
      guildId: "guild-2",
      guildName: "Guild 2",
      eventName: "Event 2",
      eventFormat: "online",
      startDate: "",
      endDate: "",
      timezone: "UTC",
      matchingChannelId: "",
      signupOpen: true,
      tracks: ["ai"]
    });

    await upsertParticipant(db, participant(evt1, "p1", "user-1", "ai_product_builder"));
    await upsertParticipant(db, participant(evt2, "p2", "user-1", "systems_api_integrator"));

    expect((await getParticipantByDiscordUser(db, evt1, "user-1"))?.participant_id).toBe("p1");
    expect((await getParticipantByDiscordUser(db, evt2, "user-1"))?.participant_id).toBe("p2");
  });

  it("filters candidates by event and team status", async () => {
    const db = new TestD1Database() as unknown as D1Database;
    const eventId = await createEvent(db, {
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
    const target = participant(eventId, "p1", "u1", "ai_product_builder");
    await upsertParticipant(db, target);
    await upsertParticipant(db, participant(eventId, "p2", "u2", "systems_api_integrator"));

    const candidates = await candidateParticipants(db, eventId, target);

    expect(candidates.map((candidate) => candidate.participant_id)).toEqual(["p2"]);
  });
});
