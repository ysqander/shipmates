import type { MatchResult, Participant, TeamMatchResult } from "../types";

const COMPLEMENTARY_CAPABILITIES = new Set([
  "ai_product_builder|systems_api_integrator",
  "ai_product_builder|ux_prototype_builder",
  "ai_product_builder|data_eval_builder",
  "systems_api_integrator|data_eval_builder",
  "systems_api_integrator|deployment_ops",
  "ux_prototype_builder|growth_story_pitch",
  "domain_expert|ai_product_builder",
  "domain_expert|data_eval_builder",
  "domain_expert|growth_story_pitch",
  "hardware_edge|systems_api_integrator",
  "hardware_edge|deployment_ops"
]);

const GOAL_SIMILARITY = new Map([
  ["portfolio|win", 0.7],
  ["learn|network", 0.7],
  ["recruit|test_idea", 0.6]
]);

const INTENSITY_ORDER = ["relaxed", "moderate", "intense", "all_nighter_ok"];
const TEAM_TARGET_SIZE = 4;

function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

function normalized(value = ""): string {
  return value.trim().toLowerCase();
}

function safeSet(value: unknown): Set<string> {
  if (!value) return new Set();
  if (Array.isArray(value)) {
    return new Set(value.map((item) => normalized(String(item))).filter(Boolean));
  }
  return new Set([normalized(String(value))].filter(Boolean));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function goalAlignment(a: string, b: string): number {
  const left = normalized(a);
  const right = normalized(b);
  if (left && left === right) return 1;
  return GOAL_SIMILARITY.get(pairKey(left, right)) ?? 0.35;
}

function intensityCompatibility(a: string, b: string): number {
  const leftIndex = INTENSITY_ORDER.indexOf(normalized(a || "moderate"));
  const rightIndex = INTENSITY_ORDER.indexOf(normalized(b || "moderate"));
  if (leftIndex < 0 || rightIndex < 0) return 0.5;
  const delta = Math.abs(leftIndex - rightIndex);
  return ({ 0: 1, 1: 0.75, 2: 0.4 } as Record<number, number>)[delta] ?? 0.2;
}

function aiWorkflowCompatibility(a: string, b: string): number {
  const left = normalized(a || "ai_native_prototyper");
  const right = normalized(b || "ai_native_prototyper");
  if (left === right) return 0.82;
  if (pairKey(left, right) === "ai_code_reviewer|ai_native_prototyper") return 1;
  if (pairKey(left, right) === "ai_eval_builder|ai_native_prototyper") return 0.95;
  if (pairKey(left, right) === "ai_eval_builder|ai_quality_skeptic") return 0.9;
  if (left === "manual_critical_paths" || right === "manual_critical_paths") return 0.72;
  return 0.78;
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

function participantEvidence(profile: Participant): number {
  const buildCount = profile.previous_builds?.filter(Boolean).length ?? 0;
  const linkCount = profile.proof_links?.length ?? 0;
  const buildDepth = (profile.previous_builds || []).join(" ").length > 120 ? 0.2 : 0;
  return clamp01(0.15 + buildCount * 0.18 + linkCount * 0.12 + buildDepth);
}

function evidenceConfidence(a: Participant, b: Participant): number {
  return (participantEvidence(a) + participantEvidence(b)) / 2;
}

function capabilityComplementarity(a: Participant, b: Participant): [number, string] {
  const capabilityA = normalized(a.desired_role || "ai_product_builder");
  const capabilityB = normalized(b.desired_role || "ai_product_builder");
  const wantsA = safeSet(a.teammates_wanted);
  const wantsB = safeSet(b.teammates_wanted);

  if (wantsA.has(capabilityB) || wantsB.has(capabilityA)) {
    return [0.92, "one profile explicitly asks for the other's capability"];
  }
  if (capabilityA !== capabilityB && COMPLEMENTARY_CAPABILITIES.has(pairKey(capabilityA, capabilityB))) {
    return [0.88, `${capabilityA} + ${capabilityB} covers complementary execution needs`];
  }
  if (capabilityA !== capabilityB) {
    return [0.72, `different capabilities (${capabilityA} vs ${capabilityB}) broaden team coverage`];
  }
  return [0.58, "same primary capability can still work if prior builds show strong execution"];
}

function riskPenalties(a: Participant, b: Participant): [number, string[]] {
  let penalties = 0;
  const risks: string[] = [];
  const capabilityA = normalized(a.desired_role);
  const capabilityB = normalized(b.desired_role);

  const avoidA = safeSet(a.roles_to_avoid);
  const avoidB = safeSet(b.roles_to_avoid);
  if (avoidA.has(capabilityB)) {
    penalties += 0.12;
    risks.push(`${a.name || "This participant"} avoids ${capabilityB}.`);
  }
  if (avoidB.has(capabilityA)) {
    penalties += 0.12;
    risks.push(`${b.name || "This participant"} avoids ${capabilityA}.`);
  }
  if (capabilityA === capabilityB && evidenceConfidence(a, b) < 0.55) {
    penalties += 0.05;
    risks.push("Same primary capability and limited prior-build evidence.");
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
    penalties += 0.05;
    risks.push("No shared track interest.");
  }
  if (participantEvidence(a) < 0.3 || participantEvidence(b) < 0.3) {
    penalties += 0.06;
    risks.push("At least one profile has weak prior-build evidence.");
  }
  return [penalties, risks];
}

export function scorePair(a: Participant, b: Participant): MatchResult {
  const [capabilityScore, capabilityReason] = capabilityComplementarity(a, b);
  const evidenceScore = evidenceConfidence(a, b);
  const goalScore = goalAlignment(a.goal_for_event, b.goal_for_event);
  const styleScore = (intensityCompatibility(a.intensity_level, b.intensity_level) + aiWorkflowCompatibility(a.ai_workflow, b.ai_workflow)) / 2;
  const availabilityScore = availabilityOverlap(a.availability, b.availability);
  const trackScore = trackOverlap(safeSet(a.track_interests), safeSet(b.track_interests));

  const weighted =
    0.3 * evidenceScore +
    0.25 * capabilityScore +
    0.15 * goalScore +
    0.1 * styleScore +
    0.1 * availabilityScore +
    0.1 * trackScore;
  const [penalties, risks] = riskPenalties(a, b);
  const finalScore = Math.trunc(Math.max(0, Math.min(100, (weighted - penalties) * 100)));

  return {
    recommended_participant: b.name || "Unknown",
    participant_id: b.participant_id,
    match_score: finalScore,
    main_reason: capabilityReason,
    what_they_add: `${b.name} brings ${b.desired_role} with prior builds: ${b.previous_builds?.slice(0, 2).join("; ") || "not described"}`,
    what_you_add_to_them: `You bring ${a.desired_role} with prior builds: ${a.previous_builds?.slice(0, 2).join("; ") || "not described"}`,
    risks: risks.length > 0 ? risks : ["No severe risk found from current data."],
    suggested_next_step: "Compare one concrete past build each, then agree on the first demo milestone."
  };
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const [head, ...tail] = items;
  return [...combinations(tail, size - 1).map((combo) => [head, ...combo]), ...combinations(tail, size)];
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function teamScore(target: Participant, candidates: Participant[]): TeamMatchResult {
  const members = [target, ...candidates];
  const pairScores = candidates.map((candidate) => scorePair(target, candidate));
  const capabilities = new Set(members.map((member) => normalized(member.desired_role)).filter(Boolean));
  const tracks = new Set(members.flatMap((member) => member.track_interests || []).map(normalized).filter(Boolean));
  const wantedCapabilities = members.flatMap((member) => member.teammates_wanted || []).map(normalized);
  const satisfiedWants = wantedCapabilities.filter((wanted) => capabilities.has(wanted)).length;
  const evidenceScore = average(members.map(participantEvidence));
  const capabilityCoverage = clamp01(capabilities.size / TEAM_TARGET_SIZE);
  const wantedCoverage = clamp01(satisfiedWants / Math.max(1, wantedCapabilities.length));
  const goalScore = average(candidates.map((candidate) => goalAlignment(target.goal_for_event, candidate.goal_for_event)));
  const availabilityScore = average(candidates.map((candidate) => availabilityOverlap(target.availability, candidate.availability)));
  const styleScore = average(candidates.map((candidate) => aiWorkflowCompatibility(target.ai_workflow, candidate.ai_workflow)));
  const trackScore = clamp01(tracks.size / Math.max(1, members.length));
  const pairAverage = average(pairScores.map((score) => score.match_score / 100));

  const riskSet = new Set(pairScores.flatMap((score) => score.risks).filter((risk) => !risk.startsWith("No severe")));
  if (!capabilities.has("growth_story_pitch")) riskSet.add("No clear story/pitch owner yet.");
  if (!capabilities.has("data_eval_builder") && members.some((member) => member.ai_workflow === "ai_native_prototyper")) {
    riskSet.add("AI-heavy team lacks an explicit eval/debugging owner.");
  }
  if (evidenceScore < 0.45) riskSet.add("Team has limited concrete past-build evidence.");

  const weighted =
    0.3 * evidenceScore +
    0.22 * capabilityCoverage +
    0.14 * wantedCoverage +
    0.12 * pairAverage +
    0.08 * goalScore +
    0.06 * availabilityScore +
    0.05 * styleScore +
    0.03 * trackScore;

  return {
    members: members.map((member) => ({
      participant_id: member.participant_id,
      discord_user_id: member.discord_user_id,
      name: member.name,
      capability: member.desired_role
    })),
    match_score: Math.trunc(Math.max(0, Math.min(100, weighted * 100))),
    main_reason: `covers ${[...capabilities].join(", ")} with ${members.length} people`,
    capability_coverage: `${capabilities.size} distinct capabilities: ${[...capabilities].join(", ")}`,
    evidence_summary: `${members.filter((member) => participantEvidence(member) >= 0.45).length}/${members.length} profiles include concrete past builds or work links`,
    risks: riskSet.size > 0 ? [...riskSet] : ["No severe risk found from current data."],
    suggested_next_step: "Have each person show one prior build, pick one owner for demo scope, and lock the first 2-hour milestone."
  };
}

export function topMatches(target: Participant, participants: Participant[], limit = 5): MatchResult[] {
  return participants
    .filter((candidate) => candidate.participant_id !== target.participant_id && candidate.team_status !== "full")
    .map((candidate) => scorePair(target, candidate))
    .sort((a, b) => b.match_score - a.match_score || a.recommended_participant.localeCompare(b.recommended_participant))
    .slice(0, limit);
}

export function topTeamSuggestions(target: Participant, participants: Participant[], limit = 3): TeamMatchResult[] {
  const candidates = participants
    .filter((candidate) => candidate.participant_id !== target.participant_id && candidate.team_status !== "full")
    .map((candidate) => ({ candidate, pairScore: scorePair(target, candidate).match_score }))
    .sort((a, b) => b.pairScore - a.pairScore || a.candidate.name.localeCompare(b.candidate.name))
    .slice(0, 12)
    .map((entry) => entry.candidate);

  if (candidates.length < 2) return [];
  const teamCombos = [2, 3, 4].flatMap((size) => combinations(candidates, size));
  return teamCombos
    .map((combo) => teamScore(target, combo))
    .sort((a, b) => b.match_score - a.match_score || a.members.map((member) => member.name).join("|").localeCompare(b.members.map((member) => member.name).join("|")))
    .slice(0, limit);
}
