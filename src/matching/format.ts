import type { MatchResult, Participant, ProofLink, TeamMatchResult } from "../types";

export const CAPABILITY_OPTIONS = [
  "ai_product_builder",
  "systems_api_integrator",
  "ux_prototype_builder",
  "data_eval_builder",
  "domain_expert",
  "growth_story_pitch",
  "deployment_ops",
  "hardware_edge"
];
export const ROLE_OPTIONS = CAPABILITY_OPTIONS;
export const GOAL_OPTIONS = ["win", "learn", "network", "portfolio", "test_idea", "recruit"];
export const INTENSITY_OPTIONS = ["relaxed", "moderate", "intense", "all_nighter_ok"];
export const SPEED_OPTIONS = ["fast_prototype", "balanced", "careful"];
export const DECISION_OPTIONS = ["leader", "consensus", "independent"];
export const COMMUNICATION_OPTIONS = ["frequent_sync", "async", "minimal"];
export const AI_WORKFLOW_OPTIONS = ["ai_native_prototyper", "ai_code_reviewer", "ai_eval_builder", "manual_critical_paths", "ai_quality_skeptic"];
export const TIMEZONE_OPTIONS = ["UTC", "America/Los_Angeles", "America/New_York", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Singapore"];
export const WORKING_HOURS_OPTIONS = ["morning", "afternoon", "evening", "late_night", "flexible"];

export function parseList(value = ""): string[] {
  return value
    .replace(/\n/g, ",")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function normalizeChannelName(value = "matchmaking"): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "matchmaking";
}

export function parseProofLinks(value = ""): ProofLink[] {
  return parseList(value)
    .filter((url) => isValidHttpUrl(url))
    .map((url) => ({ url, type: "other", summary: "participant supplied proof link" }));
}

export function parseBuildExamples(value = ""): string[] {
  return value
    .replace(/\n+/g, "\n")
    .split(/\n|;/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);
}

export function invalidProofLinks(value = ""): string[] {
  return parseList(value).filter((url) => !isValidHttpUrl(url));
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function displayLabel(value = ""): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export function normalizeChoice(value: string | undefined, allowed: string[], fallback: string): string {
  const candidate = (value || "").trim().toLowerCase().replace(/\s+/g, "_");
  return allowed.includes(candidate) ? candidate : fallback;
}

export function profileSummary(profile: Participant): string {
  const tracks = profile.track_interests?.join(", ") || "none";
  const builds = profile.previous_builds?.slice(0, 3).join("; ") || "not described";
  const teammates = profile.teammates_wanted?.join(", ") || "none";
  const links = profile.proof_links?.length ?? 0;
  const lines = [
    `**${profile.name}**`,
    `Capability: \`${profile.desired_role}\` | Goal: \`${profile.goal_for_event}\` | Intensity: \`${profile.intensity_level}\``,
    `Tracks: ${tracks}`,
    `Past builds: ${builds}`,
    `Domain: ${profile.domain_expertise || "none specified"} | AI workflow: \`${profile.ai_workflow || "not specified"}\``,
    `Wants capabilities: ${teammates}`,
    `Work example links: ${links}`
  ];
  if (profile.availability?.timezone || profile.availability?.working_hours || profile.preferred_work_style?.communication_style !== "not_collected") {
    lines.push(
      `Online fit: ${profile.availability?.timezone || "timezone not set"} | ${profile.availability?.working_hours || "hours not set"} | ${profile.preferred_work_style?.communication_style || "communication not set"}`
    );
  }
  return lines.join("\n");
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

function contactLabel(member: TeamMatchResult["members"][number]): string {
  const capability = displayLabel(member.capability);
  if (member.discord_user_id && /^\d{15,22}$/.test(member.discord_user_id)) {
    return `- **${member.name}** <@${member.discord_user_id}> - ${capability}`;
  }
  return `- **${member.name}** - ${capability}`;
}

function teamBlock(team: TeamMatchResult, index: number): string {
  const watch = team.risks.slice(0, 1).join("; ");
  return [
    `**Team ${index + 1}** - score \`${team.match_score}\``,
    `**Members**`,
    team.members.map(contactLabel).join("\n"),
    `**Why**: ${team.main_reason}`,
    `**Proof**: ${team.evidence_summary}`,
    `**Watch**: ${watch}`
  ].join("\n");
}

export function teamsSummary(name: string, teams: TeamMatchResult[]): string {
  if (teams.length === 0) return "No balanced team suggestions yet. Ask at least two more participants to sign up with past-build examples.";
  const header = [`Balanced team suggestions for **${name}**`, "_Top options from the latest published round._"].join("\n");
  const topTwo = `${header}\n\n${teams.slice(0, 2).map(teamBlock).join("\n\n")}`;
  if (topTwo.length <= 1900) return topTwo;

  const topOne = `${header}\n\n${teamBlock(teams[0], 0)}`;
  if (topOne.length <= 1900) return topOne;

  return [
    header,
    "",
    `**Team 1** - score \`${teams[0].match_score}\``,
    `**Members**`,
    teams[0].members.map(contactLabel).join("\n"),
    `**Why**: ${teams[0].main_reason}`,
    "This result was shortened to fit Discord's message limit."
  ].join("\n");
}
