from __future__ import annotations

from bot.engine import top_matches
from bot.signup import build_participant_payload, matches_summary, parse_list, parse_proof_links


def test_parse_list_accepts_commas_and_newlines():
    assert parse_list("python, fastapi\nsqlite") == ["python", "fastapi", "sqlite"]


def test_build_participant_payload_preserves_event_identity():
    payload = build_participant_payload(
        {
            "name": "Avery",
            "desired_role": "backend",
            "strongest_skills": ["python"],
            "can_ship": ["api"],
            "goal_for_event": "win",
            "intensity_level": "intense",
            "track_interests": ["ai"],
            "teammates_wanted": ["frontend"],
            "proof_links": parse_proof_links("https://github.com/example"),
        },
        event_id="evt-1",
        discord_user_id="u1",
    )

    assert payload["event_id"] == "evt-1"
    assert payload["discord_user_id"] == "u1"
    assert payload["proof_links"][0]["url"] == "https://github.com/example"


def test_matches_summary_formats_ranked_results():
    avery = {
        "participant_id": "p1",
        "name": "Avery",
        "team_status": "looking",
        "track_interests": ["ai"],
        "desired_role": "backend",
        "roles_to_avoid": [],
        "strongest_skills": ["python"],
        "goal_for_event": "win",
        "intensity_level": "intense",
        "availability": {"full_event": True, "hours_available": 24},
        "teammates_wanted": ["frontend"],
        "proof_links": [],
    }
    maya = {
        **avery,
        "participant_id": "p2",
        "name": "Maya",
        "desired_role": "frontend",
        "strongest_skills": ["react"],
        "teammates_wanted": ["backend"],
    }

    summary = matches_summary("Avery", top_matches(avery, [avery, maya]))

    assert "Top matches for **Avery**" in summary
    assert "**Maya**" in summary
    assert "score" in summary
