import type { MatchResult, Participant } from "../types";

const ROLE_COMPLEMENT_PAIRS = new Set([
  "backend|frontend",
  "ai_ml|frontend",
  "ai_ml|domain",
  "backend|design",
  "backend|pitch",
  "backend|product",
  "backend|hardware",
  "backend|devops"
]);

const GOAL_SIMILARITY = new Map([
  ["portfolio|win", 0.7],
  ["learn|network", 0.7],
  ["recruit|test_idea", 0.6]
]);

const INTENSITY_ORDER = ["relaxed", "moderate", "intense", "all_nighter_ok"];

function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

function safeSet(value: unknown): Set<string> {
  if (!value) return new Set();
  if (Array.isArray(value)) {
    return new Set(value.map((item) => String(item).trim().toLowerCase()).filter(Boolean));
  }
  return new Set([String(value).trim().toLowerCase()].filter(Boolean));
}

function goalAlignment(a: string, b: string): number {
  const left = (a || "").toLowerCase().trim();
  const right = (b || "").toLowerCase().trim();
  if (left && left === right) return 1;
  return GOAL_SIMILARITY.get(pairKey(left, right)) ?? 0.35;
}

function intensityCompatibility(a: string, b: string): number {
  const left = (a || "moderate").toLowerCase().trim();
  const right = (b || "moderate").toLowerCase().trim();
  const leftIndex = INTENSITY_ORDER.indexOf(left);
  const rightIndex = INTENSITY_ORDER.indexOf(right);
  if (leftIndex < 0 || rightIndex < 0) return 0.5;
  const delta = Math.abs(leftIndex - rightIndex);
  return ({ 0: 1, 1: 0.75, 2: 0.4 } as Record<number, number>)[delta] ?? 0.2;
}

function availabilityOverlap(a: Participant["availability"], b: Participant["availability"]): number {
  const leftHours = Number(a?.hours_available);
  const rightHours = Number(b?.hours_available);
  if (Number.isFinite(leftHours) && Number.isFinite(rightHours) && Math.max(leftHours, rightHours) > 0) {
    return Math.max(0, Math.min(1, Math.min(leftHours, rightHours) / Math.max(leftHours, rightHours)));
  }
  return Boolean(a?.full_event) === Boolean(b?.full_event) ? 1 : 0.45;
}

function trackOverlap(aTracks: Set<string>, bTracks: Set<string>): number {
  if (aTracks.size === 0 || bTracks.size === 0) return 0.15;
  const intersection = [...aTracks].filter((track) => bTracks.has(track)).length;
  const union = new Set([...aTracks, ...bTracks]).size;
  return union > 0 ? intersection / union : 0;
}

function evidenceConfidence(a: Participant, b: Participant): number {
  const score = Math.min(1, ((a.proof_links?.length ?? 0) + (b.proof_links?.length ?? 0)) / 4);
  return Math.max(score, 0.2);
}

function skillComplementarity(a: Participant, b: Participant): [number, string] {
  const roleA = (a.desired_role || "other").toLowerCase();
  const roleB = (b.desired_role || "other").toLowerCase();
  const wantsA = safeSet(a.teammates_wanted);
  const wantsB = safeSet(b.teammates_wanted);

  if (roleA !== roleB && ROLE_COMPLEMENT_PAIRS.has(pairKey(roleA, roleB))) {
    return [0.95, `${roleA} + ${roleB} covers complementary functions`];
  }
  if (wantsA.has(roleB) || wantsB.has(roleA)) {
    return [0.82, "at least one of you explicitly wants the other's role"];
  }
  if (roleA !== roleB) {
    return [0.68, `different roles (${roleA} vs ${roleB}) create broader coverage`];
  }
  return [0.35, "same primary role may duplicate capability"];
}

function riskPenalties(a: Participant, b: Participant): [number, string[]] {
  let penalties = 0;
  const risks: string[] = [];
  const roleA = (a.desired_role || "").toLowerCase();
  const roleB = (b.desired_role || "").toLowerCase();

  if (roleA === roleB) {
    penalties += 0.09;
    risks.push("Both profiles list the same primary role.");
  }

  const avoidA = safeSet(a.roles_to_avoid);
  const avoidB = safeSet(b.roles_to_avoid);
  if (avoidA.has(roleB)) {
    penalties += 0.1;
    risks.push(`${a.name || "This participant"} avoids working with ${roleB} responsibilities.`);
  }
  if (avoidB.has(roleA)) {
    penalties += 0.1;
    risks.push(`${b.name || "This participant"} avoids working with ${roleA} responsibilities.`);
  }

  if (availabilityOverlap(a.availability, b.availability) < 0.45) {
    penalties += 0.12;
    risks.push("Major availability mismatch.");
  }
  if (intensityCompatibility(a.intensity_level, b.intensity_level) < 0.45) {
    penalties += 0.12;
    risks.push("Major intensity mismatch.");
  }
  if (trackOverlap(safeSet(a.track_interests), safeSet(b.track_interests)) === 0) {
    penalties += 0.07;
    risks.push("No shared track interest.");
  }
  if (a.profile_confidence === "low" || b.profile_confidence === "low") {
    penalties += 0.04;
    risks.push("At least one profile has low confidence.");
  }
  return [penalties, risks];
}

export function scorePair(a: Participant, b: Participant): MatchResult {
  const [skillScore, skillReason] = skillComplementarity(a, b);
  const goalScore = goalAlignment(a.goal_for_event, b.goal_for_event);
  const styleScore = (intensityCompatibility(a.intensity_level, b.intensity_level) + 0.5) / 1.5;
  const availabilityScore = availabilityOverlap(a.availability, b.availability);
  const trackScore = trackOverlap(safeSet(a.track_interests), safeSet(b.track_interests));
  const evidenceScore = evidenceConfidence(a, b);

  const weighted =
    0.35 * skillScore +
    0.2 * goalScore +
    0.15 * styleScore +
    0.15 * availabilityScore +
    0.1 * trackScore +
    0.05 * evidenceScore;
  const [penalties, risks] = riskPenalties(a, b);
  const finalScore = Math.trunc(Math.max(0, Math.min(100, (weighted - penalties) * 100)));

  return {
    recommended_participant: b.name || "Unknown",
    participant_id: b.participant_id,
    match_score: finalScore,
    main_reason: skillReason,
    what_they_add: `${b.name} brings ${b.desired_role} strength with skills: ${b.strongest_skills?.join(", ") || "unspecified"}`,
    what_you_add_to_them: `You bring ${a.desired_role} strength with skills: ${a.strongest_skills?.join(", ") || "unspecified"}`,
    risks: risks.length > 0 ? risks : ["No severe risk found from current data."],
    suggested_next_step: "Schedule a 10-minute Discord call and verify roles, availability, and first demo milestone."
  };
}

export function topMatches(target: Participant, participants: Participant[], limit = 5): MatchResult[] {
  return participants
    .filter((candidate) => candidate.participant_id !== target.participant_id && candidate.team_status !== "full")
    .map((candidate) => scorePair(target, candidate))
    .sort((a, b) => b.match_score - a.match_score)
    .slice(0, limit);
}
