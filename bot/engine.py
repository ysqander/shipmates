from __future__ import annotations

from dataclasses import dataclass
from typing import Any

ROLE_COMPLEMENT_PAIRS = {
    frozenset(("frontend", "backend")),
    frozenset(("frontend", "ai_ml")),
    frozenset(("ai_ml", "domain")),
    frozenset(("backend", "design")),
    frozenset(("pitch", "backend")),
    frozenset(("product", "backend")),
    frozenset(("hardware", "backend")),
    frozenset(("devops", "backend")),
}

GOAL_SIMILARITY = {
    ("win", "portfolio"): 0.7,
    ("learn", "network"): 0.7,
    ("test_idea", "recruit"): 0.6,
}

INTENSITY_ORDER = ["relaxed", "moderate", "intense", "all_nighter_ok"]


@dataclass
class MatchResult:
    recommended_participant: str
    participant_id: str
    match_score: int
    main_reason: str
    what_they_add: str
    what_you_add_to_them: str
    risks: list[str]
    suggested_next_step: str


def _safe_set(value: Any) -> set[str]:
    if not value:
        return set()
    if isinstance(value, list):
        return {str(v).strip().lower() for v in value if str(v).strip()}
    return {str(value).strip().lower()}


def _goal_alignment(a: str, b: str) -> float:
    a = (a or "").lower().strip()
    b = (b or "").lower().strip()
    if a == b and a:
        return 1.0
    return GOAL_SIMILARITY.get((a, b), GOAL_SIMILARITY.get((b, a), 0.35))


def _intensity_compatibility(a: str, b: str) -> float:
    a = (a or "moderate").lower().strip()
    b = (b or "moderate").lower().strip()
    if a not in INTENSITY_ORDER or b not in INTENSITY_ORDER:
        return 0.5
    delta = abs(INTENSITY_ORDER.index(a) - INTENSITY_ORDER.index(b))
    return {0: 1.0, 1: 0.75, 2: 0.4}.get(delta, 0.2)


def _availability_overlap(a: dict[str, Any], b: dict[str, Any]) -> float:
    if not isinstance(a, dict) or not isinstance(b, dict):
        return 0.5
    ah = a.get("hours_available")
    bh = b.get("hours_available")
    if isinstance(ah, (int, float)) and isinstance(bh, (int, float)):
        ratio = min(ah, bh) / max(ah, bh) if max(ah, bh) > 0 else 0.0
        return max(0.0, min(1.0, ratio))
    a_full = bool(a.get("full_event", False))
    b_full = bool(b.get("full_event", False))
    return 1.0 if a_full == b_full else 0.45


def _track_overlap(a_tracks: set[str], b_tracks: set[str]) -> float:
    if not a_tracks or not b_tracks:
        return 0.15
    inter = len(a_tracks.intersection(b_tracks))
    union = len(a_tracks.union(b_tracks))
    return inter / union if union else 0.0


def _evidence_confidence(a: dict[str, Any], b: dict[str, Any]) -> float:
    a_links = len(a.get("proof_links") or [])
    b_links = len(b.get("proof_links") or [])
    score = min(1.0, (a_links + b_links) / 4)
    return max(score, 0.2)


def _skill_complementarity(a: dict[str, Any], b: dict[str, Any]) -> tuple[float, str]:
    role_a = (a.get("desired_role") or "other").lower()
    role_b = (b.get("desired_role") or "other").lower()
    pair = frozenset((role_a, role_b))
    wants_a = _safe_set(a.get("teammates_wanted"))
    wants_b = _safe_set(b.get("teammates_wanted"))

    if role_a != role_b and pair in ROLE_COMPLEMENT_PAIRS:
        return 0.95, f"{role_a} + {role_b} covers complementary functions"
    if role_b in wants_a or role_a in wants_b:
        return 0.82, "at least one of you explicitly wants the other's role"
    if role_a != role_b:
        return 0.68, f"different roles ({role_a} vs {role_b}) create broader coverage"
    return 0.35, "same primary role may duplicate capability"


def _risk_penalties(a: dict[str, Any], b: dict[str, Any]) -> tuple[float, list[str]]:
    penalties = 0.0
    risks: list[str] = []

    if (a.get("desired_role") or "").lower() == (b.get("desired_role") or "").lower():
        penalties += 0.09
        risks.append("Both profiles list the same primary role.")

    role_a = (a.get("desired_role") or "").lower()
    role_b = (b.get("desired_role") or "").lower()
    avoid_a = _safe_set(a.get("roles_to_avoid"))
    avoid_b = _safe_set(b.get("roles_to_avoid"))
    if role_b in avoid_a:
        penalties += 0.10
        risks.append(f"{a.get('name', 'This participant')} avoids working with {role_b} responsibilities.")
    if role_a in avoid_b:
        penalties += 0.10
        risks.append(f"{b.get('name', 'This participant')} avoids working with {role_a} responsibilities.")

    avail = _availability_overlap(a.get("availability", {}), b.get("availability", {}))
    if avail < 0.45:
        penalties += 0.12
        risks.append("Major availability mismatch.")

    inten = _intensity_compatibility(a.get("intensity_level", ""), b.get("intensity_level", ""))
    if inten < 0.45:
        penalties += 0.12
        risks.append("Major intensity mismatch.")

    tracks = _track_overlap(_safe_set(a.get("track_interests")), _safe_set(b.get("track_interests")))
    if tracks == 0:
        penalties += 0.07
        risks.append("No shared track interest.")

    if (a.get("profile_confidence") == "low") or (b.get("profile_confidence") == "low"):
        penalties += 0.04
        risks.append("At least one profile has low confidence.")

    return penalties, risks


def score_pair(a: dict[str, Any], b: dict[str, Any]) -> MatchResult:
    skill_score, skill_reason = _skill_complementarity(a, b)
    goal_score = _goal_alignment(a.get("goal_for_event", ""), b.get("goal_for_event", ""))

    style_score = (
        _intensity_compatibility(a.get("intensity_level", ""), b.get("intensity_level", ""))
        + 0.5
    ) / 1.5

    availability_score = _availability_overlap(a.get("availability", {}), b.get("availability", {}))
    track_score = _track_overlap(_safe_set(a.get("track_interests")), _safe_set(b.get("track_interests")))
    evidence_score = _evidence_confidence(a, b)

    weighted = (
        0.35 * skill_score
        + 0.20 * goal_score
        + 0.15 * style_score
        + 0.15 * availability_score
        + 0.10 * track_score
        + 0.05 * evidence_score
    )

    penalties, risks = _risk_penalties(a, b)
    final_score = int(max(0, min(100, (weighted - penalties) * 100)))

    what_they_add = f"{b.get('name')} brings {b.get('desired_role')} strength with skills: {', '.join(b.get('strongest_skills') or []) or 'unspecified'}"
    what_you_add = f"You bring {a.get('desired_role')} strength with skills: {', '.join(a.get('strongest_skills') or []) or 'unspecified'}"

    suggested_next = "Schedule a 10-minute Discord call and verify roles, availability, and first demo milestone."

    return MatchResult(
        recommended_participant=b.get("name", "Unknown"),
        participant_id=b.get("participant_id", ""),
        match_score=final_score,
        main_reason=skill_reason,
        what_they_add=what_they_add,
        what_you_add_to_them=what_you_add,
        risks=risks or ["No severe risk found from current data."],
        suggested_next_step=suggested_next,
    )


def top_matches(target: dict[str, Any], participants: list[dict[str, Any]], limit: int = 5) -> list[MatchResult]:
    eligible = [
        p for p in participants
        if p.get("participant_id") != target.get("participant_id") and p.get("team_status") != "full"
    ]
    ranked = [score_pair(target, p) for p in eligible]
    ranked.sort(key=lambda r: r.match_score, reverse=True)
    return ranked[:limit]
