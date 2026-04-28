import { describe, expect, it } from "vitest";
import { topMatches } from "../src/matching/scorer";
import type { Participant } from "../src/types";

const base: Participant = {
  participant_id: "p1",
  event_id: "evt-1",
  discord_user_id: "u1",
  name: "Avery",
  team_status: "looking",
  track_interests: ["voice_ai", "developer_tools"],
  desired_role: "backend",
  roles_to_avoid: ["pitch"],
  strongest_skills: ["python", "fastapi", "postgres"],
  can_ship: ["api integration", "deployment"],
  goal_for_event: "win",
  intensity_level: "intense",
  availability: { full_event: true, hours_available: 26 },
  teammates_wanted: ["frontend", "pitch"],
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
  it("keeps deterministic role-complement recommendations", () => {
    const maya: Participant = {
      ...base,
      participant_id: "p2",
      discord_user_id: "u2",
      name: "Maya",
      desired_role: "frontend",
      roles_to_avoid: [],
      strongest_skills: ["react", "typescript", "ui"],
      teammates_wanted: ["backend", "ai_ml"]
    };
    const noah: Participant = {
      ...base,
      participant_id: "p3",
      discord_user_id: "u3",
      name: "Noah",
      track_interests: ["healthcare"],
      desired_role: "product",
      goal_for_event: "portfolio",
      intensity_level: "moderate",
      proof_links: []
    };

    const matches = topMatches(base, [base, noah, maya]);

    expect(matches[0].recommended_participant).toBe("Maya");
    expect(matches[0].match_score).toBeGreaterThan(matches[1].match_score);
    expect(matches[0].main_reason).toContain("backend + frontend");
  });
});
