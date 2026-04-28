import type { MatchResult, Participant, ProofLink } from "../types";

export const ROLE_OPTIONS = ["frontend", "backend", "ai_ml", "product", "design", "pitch", "domain", "hardware", "devops", "other"];
export const GOAL_OPTIONS = ["win", "learn", "network", "portfolio", "test_idea", "recruit"];
export const INTENSITY_OPTIONS = ["relaxed", "moderate", "intense", "all_nighter_ok"];
export const SPEED_OPTIONS = ["fast_prototype", "balanced", "careful"];
export const DECISION_OPTIONS = ["leader", "consensus", "independent"];
export const COMMUNICATION_OPTIONS = ["frequent_sync", "async", "minimal"];

export function parseList(value = ""): string[] {
  return value
    .replace(/\n/g, ",")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseProofLinks(value = ""): ProofLink[] {
  return parseList(value).map((url) => ({ url, type: "other", summary: "participant supplied proof link" }));
}

export function normalizeChoice(value: string | undefined, allowed: string[], fallback: string): string {
  const candidate = (value || "").trim().toLowerCase().replace(/\s+/g, "_");
  return allowed.includes(candidate) ? candidate : fallback;
}

export function profileSummary(profile: Participant): string {
  const tracks = profile.track_interests?.join(", ") || "none";
  const skills = profile.strongest_skills?.join(", ") || "unspecified";
  const teammates = profile.teammates_wanted?.join(", ") || "none";
  const hours = profile.availability?.hours_available ?? "unknown";
  return [
    `**${profile.name}**`,
    `Role: \`${profile.desired_role}\` | Goal: \`${profile.goal_for_event}\` | Intensity: \`${profile.intensity_level}\``,
    `Tracks: ${tracks}`,
    `Skills: ${skills}`,
    `Wants teammates: ${teammates}`,
    `Availability: ${hours} hours`
  ].join("\n");
}

export function matchesSummary(name: string, matches: MatchResult[]): string {
  if (matches.length === 0) return "No eligible matches yet. Ask more participants to sign up.";
  const lines = [`Top matches for **${name}**:`];
  for (const [index, match] of matches.entries()) {
    lines.push(
      `${index + 1}. **${match.recommended_participant}** - score \`${match.match_score}\`\n` +
        `   reason: ${match.main_reason}\n` +
        `   adds: ${match.what_they_add}\n` +
        `   risks: ${match.risks.slice(0, 2).join("; ")}\n` +
        `   next: ${match.suggested_next_step}`
    );
  }
  return lines.join("\n");
}
