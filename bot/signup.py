from __future__ import annotations

import uuid
from typing import Any

ROLE_OPTIONS = ["frontend", "backend", "ai_ml", "product", "design", "pitch", "domain", "hardware", "devops", "other"]
GOAL_OPTIONS = ["win", "learn", "network", "portfolio", "test_idea", "recruit"]
INTENSITY_OPTIONS = ["relaxed", "moderate", "intense", "all_nighter_ok"]
SPEED_OPTIONS = ["fast_prototype", "balanced", "careful"]
DECISION_OPTIONS = ["leader", "consensus", "independent"]
COMMUNICATION_OPTIONS = ["frequent_sync", "async", "minimal"]


def parse_list(value: str) -> list[str]:
    return [part.strip() for part in value.replace("\n", ",").split(",") if part.strip()]


def parse_proof_links(value: str) -> list[dict[str, str]]:
    links = []
    for url in parse_list(value):
        links.append({"url": url, "type": "other", "summary": "participant supplied proof link"})
    return links


def normalize_choice(value: str, allowed: list[str], default: str) -> str:
    candidate = value.strip().lower().replace(" ", "_")
    return candidate if candidate in allowed else default


def build_participant_payload(
    draft: dict[str, Any],
    *,
    event_id: str,
    discord_user_id: str,
) -> dict[str, Any]:
    return {
        "participant_id": draft.get("participant_id") or str(uuid.uuid4()),
        "event_id": event_id,
        "discord_user_id": str(discord_user_id),
        "name": draft["name"],
        "team_status": draft.get("team_status", "looking"),
        "track_interests": draft.get("track_interests", []),
        "desired_role": draft["desired_role"],
        "roles_to_avoid": draft.get("roles_to_avoid", []),
        "strongest_skills": draft.get("strongest_skills", []),
        "what_can_you_ship_this_weekend": draft.get("can_ship", []),
        "goal_for_event": draft["goal_for_event"],
        "intensity_level": draft["intensity_level"],
        "preferred_work_style": draft.get(
            "preferred_work_style",
            {
                "speed_vs_quality": "balanced",
                "decision_style": "consensus",
                "communication_style": "frequent_sync",
            },
        ),
        "availability": draft.get("availability", {"full_event": False, "hours_available": 0}),
        "teammates_wanted": draft.get("teammates_wanted", []),
        "bad_fit_team_description": draft.get("bad_fit_team_description", ""),
        "proof_links": draft.get("proof_links", []),
        "profile_confidence": draft.get("profile_confidence", "medium"),
    }


def profile_summary(profile: dict[str, Any]) -> str:
    tracks = ", ".join(profile.get("track_interests") or []) or "none"
    skills = ", ".join(profile.get("strongest_skills") or []) or "unspecified"
    teammates = ", ".join(profile.get("teammates_wanted") or []) or "none"
    availability = profile.get("availability") or {}
    hours = availability.get("hours_available", "unknown")
    return (
        f"**{profile.get('name', 'Unnamed')}**\n"
        f"Role: `{profile.get('desired_role', 'other')}` | Goal: `{profile.get('goal_for_event', 'learn')}` | "
        f"Intensity: `{profile.get('intensity_level', 'moderate')}`\n"
        f"Tracks: {tracks}\n"
        f"Skills: {skills}\n"
        f"Wants teammates: {teammates}\n"
        f"Availability: {hours} hours"
    )


def matches_summary(name: str, matches: list[Any]) -> str:
    if not matches:
        return "No eligible matches yet. Ask more participants to sign up."
    lines = [f"Top matches for **{name}**:"]
    for idx, match in enumerate(matches, start=1):
        risk_text = "; ".join(match.risks[:2])
        lines.append(
            f"{idx}. **{match.recommended_participant}** - score `{match.match_score}`\n"
            f"   reason: {match.main_reason}\n"
            f"   adds: {match.what_they_add}\n"
            f"   risks: {risk_text}\n"
            f"   next: {match.suggested_next_step}"
        )
    return "\n".join(lines)
