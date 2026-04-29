import { describe, expect, it } from "vitest";
import { teamsSummary } from "../src/matching/format";
import { scorePair, topTeamSuggestions } from "../src/matching/scorer";
import type { Participant } from "../src/types";

const base: Participant = {
  participant_id: "p1",
  event_id: "evt-1",
  discord_user_id: "u1",
  name: "Avery",
  team_status: "looking",
  track_interests: ["voice_ai", "developer_tools"],
  desired_role: "ai_product_builder",
  roles_to_avoid: ["pitch"],
  strongest_skills: ["ai prototyping", "product scope"],
  can_ship: ["ai workflow", "demo scope"],
  previous_builds: ["shipped an AI onboarding assistant", "built a Discord workflow prototype"],
  domain_expertise: "developer tools",
  goal_for_event: "win",
  intensity_level: "intense",
  ai_workflow: "ai_native_prototyper",
  availability: { full_event: true, hours_available: 26 },
  teammates_wanted: ["systems_api_integrator", "growth_story_pitch"],
  preferred_work_style: {
    speed_vs_quality: "balanced",
    decision_style: "consensus",
    communication_style: "frequent_sync"
  },
  bad_fit_team_description: "all idea, no builders",
  proof_links: [{ url: "https://github.com/example/avery", type: "github", summary: "hackathon APIs" }],
  profile_confidence: "high"
};

describe("matching scorer", () => {
  it("suggests balanced teams driven by capability coverage and past builds", () => {
    const integrator: Participant = {
      ...base,
      participant_id: "p2",
      discord_user_id: "100000000000000002",
      name: "Maya",
      desired_role: "systems_api_integrator",
      roles_to_avoid: [],
      strongest_skills: ["typescript", "api integration"],
      previous_builds: ["built a payments API demo", "shipped a Cloudflare Worker integration"],
      ai_workflow: "ai_code_reviewer",
      teammates_wanted: ["ai_product_builder", "data_eval_builder"]
    };
    const story: Participant = {
      ...base,
      participant_id: "p3",
      discord_user_id: "u3",
      name: "Noah",
      desired_role: "growth_story_pitch",
      previous_builds: ["created a winning demo narrative for a hackathon"],
      goal_for_event: "portfolio",
      intensity_level: "moderate",
      ai_workflow: "ai_quality_skeptic",
      proof_links: []
    };
    const evals: Participant = {
      ...base,
      participant_id: "p4",
      discord_user_id: "u4",
      name: "Rin",
      desired_role: "data_eval_builder",
      previous_builds: ["built an eval harness for an AI search tool"],
      ai_workflow: "ai_eval_builder"
    };

    const teams = topTeamSuggestions(base, [base, story, integrator, evals]);

    expect(new Set(teams[0].members.map((member) => member.name))).toEqual(new Set(["Avery", "Maya", "Noah", "Rin"]));
    expect(teams[0].capability_coverage).toContain("systems_api_integrator");
    expect(teams[0].evidence_summary).toContain("profiles include concrete past builds");
  });

  it("keeps team summaries inside Discord's interaction message size", () => {
    const integrator: Participant = {
      ...base,
      participant_id: "p2",
      discord_user_id: "100000000000000002",
      name: "Maya With A Deliberately Long Demo Name",
      desired_role: "systems_api_integrator",
      previous_builds: ["built a payments API demo", "shipped a Cloudflare Worker integration"],
      ai_workflow: "ai_code_reviewer"
    };
    const story: Participant = {
      ...base,
      participant_id: "p3",
      discord_user_id: "100000000000000003",
      name: "Noah With A Deliberately Long Story Name",
      desired_role: "growth_story_pitch",
      previous_builds: ["created a winning demo narrative for a hackathon"],
      proof_links: []
    };
    const evals: Participant = {
      ...base,
      participant_id: "p4",
      discord_user_id: "100000000000000004",
      name: "Rin With A Deliberately Long Evals Name",
      desired_role: "data_eval_builder",
      previous_builds: ["built an eval harness for an AI search tool"],
      ai_workflow: "ai_eval_builder"
    };

    const teams = topTeamSuggestions(base, [base, story, integrator, evals]);
    const summary = teamsSummary(base.name, teams);

    expect(summary).toContain("Balanced team suggestions");
    expect(summary).toContain("<@100000000000000002>");
    expect(summary.length).toBeLessThanOrEqual(1600);
  });

  it("penalizes matches with no shared track when both chose tracks", () => {
    const sameTrack: Participant = {
      ...base,
      participant_id: "p2",
      discord_user_id: "100000000000000002",
      name: "Maya",
      desired_role: "systems_api_integrator",
      track_interests: ["developer_tools"],
      previous_builds: ["built a payments API demo", "shipped a Cloudflare Worker integration"]
    };
    const differentTrack: Participant = {
      ...sameTrack,
      participant_id: "p3",
      discord_user_id: "100000000000000003",
      name: "Rafa",
      track_interests: ["climate"]
    };

    const sameTrackScore = scorePair(base, sameTrack);
    const differentTrackScore = scorePair(base, differentTrack);

    expect(sameTrackScore.match_score).toBeGreaterThan(differentTrackScore.match_score);
    expect(differentTrackScore.risks).toContain("No shared track interest despite both profiles choosing tracks.");
  });

  it("prefers team suggestions that include the target's track", () => {
    const sharedTrackIntegrator: Participant = {
      ...base,
      participant_id: "p2",
      discord_user_id: "100000000000000002",
      name: "Maya",
      desired_role: "systems_api_integrator",
      track_interests: ["developer_tools"],
      previous_builds: ["built a payments API demo", "shipped a Cloudflare Worker integration"]
    };
    const sharedTrackStory: Participant = {
      ...base,
      participant_id: "p3",
      discord_user_id: "100000000000000003",
      name: "Noah",
      desired_role: "growth_story_pitch",
      track_interests: ["voice_ai"],
      previous_builds: ["created a winning demo narrative for a hackathon"]
    };
    const differentTrackBuilder: Participant = {
      ...base,
      participant_id: "p4",
      discord_user_id: "100000000000000004",
      name: "Rafa",
      desired_role: "data_eval_builder",
      track_interests: ["climate"],
      previous_builds: ["built an eval harness for an AI search tool"]
    };

    const teams = topTeamSuggestions(base, [base, sharedTrackIntegrator, sharedTrackStory, differentTrackBuilder]);

    expect(teams[0].members.map((member) => member.name)).toContain("Maya");
    expect(teams[0].members.map((member) => member.name)).toContain("Noah");
    expect(teams[0].risks).not.toContain("Team is weak on shared track interest with you.");
  });
});
