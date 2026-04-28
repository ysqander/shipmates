from __future__ import annotations

import sqlite3

from bot.db import (
    DEFAULT_EVENT_ID,
    fetch_all,
    fetch_by_discord_user,
    init_db,
    upsert_event,
    upsert_participant,
)


def _event(event_id: str, guild_id: str) -> dict[str, object]:
    return {
        "event_id": event_id,
        "organizer_discord_user_id": "org-1",
        "guild_id": guild_id,
        "guild_name": f"Guild {guild_id}",
        "event_name": f"Event {event_id}",
        "tracks": ["ai", "developer_tools"],
        "signup_open": True,
    }


def _participant(event_id: str, participant_id: str, discord_user_id: str, name: str) -> dict[str, object]:
    return {
        "participant_id": participant_id,
        "event_id": event_id,
        "discord_user_id": discord_user_id,
        "name": name,
        "team_status": "looking",
        "track_interests": ["ai"],
        "desired_role": "backend",
        "roles_to_avoid": [],
        "strongest_skills": ["python"],
        "what_can_you_ship_this_weekend": ["api"],
        "goal_for_event": "win",
        "intensity_level": "intense",
        "availability": {"full_event": True, "hours_available": 24},
        "teammates_wanted": ["frontend"],
    }


def test_init_db_migrates_legacy_participants(tmp_path):
    db_path = tmp_path / "legacy.sqlite3"
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE participants (
              participant_id TEXT PRIMARY KEY,
              discord_user_id TEXT UNIQUE,
              name TEXT NOT NULL,
              team_status TEXT NOT NULL DEFAULT 'looking',
              track_interests TEXT NOT NULL DEFAULT '[]',
              desired_role TEXT NOT NULL,
              roles_to_avoid TEXT NOT NULL DEFAULT '[]',
              strongest_skills TEXT NOT NULL DEFAULT '[]',
              can_ship TEXT NOT NULL DEFAULT '[]',
              goal_for_event TEXT NOT NULL,
              intensity_level TEXT NOT NULL,
              preferred_work_style TEXT NOT NULL DEFAULT '{}',
              availability TEXT NOT NULL DEFAULT '{}',
              teammates_wanted TEXT NOT NULL DEFAULT '[]',
              bad_fit_team_description TEXT NOT NULL DEFAULT '',
              proof_links TEXT NOT NULL DEFAULT '[]',
              profile_confidence TEXT NOT NULL DEFAULT 'medium'
            )
            """
        )
        conn.execute(
            """
            INSERT INTO participants (
              participant_id, discord_user_id, name, desired_role, goal_for_event, intensity_level
            ) VALUES ('p1', 'u1', 'Avery', 'backend', 'win', 'intense')
            """
        )

    init_db(db_path)

    participant = fetch_by_discord_user("u1", DEFAULT_EVENT_ID, db_path)
    assert participant is not None
    assert participant["event_id"] == DEFAULT_EVENT_ID


def test_same_discord_user_can_join_multiple_events(tmp_path):
    db_path = tmp_path / "events.sqlite3"
    init_db(db_path)
    upsert_event(_event("evt-1", "guild-1"), db_path)
    upsert_event(_event("evt-2", "guild-2"), db_path)

    upsert_participant(_participant("evt-1", "p1", "u1", "Avery"), db_path)
    upsert_participant(_participant("evt-2", "p2", "u1", "Avery Two"), db_path)

    assert fetch_by_discord_user("u1", "evt-1", db_path)["name"] == "Avery"
    assert fetch_by_discord_user("u1", "evt-2", db_path)["name"] == "Avery Two"


def test_fetch_all_filters_by_event(tmp_path):
    db_path = tmp_path / "filter.sqlite3"
    init_db(db_path)
    upsert_event(_event("evt-1", "guild-1"), db_path)
    upsert_event(_event("evt-2", "guild-2"), db_path)
    upsert_participant(_participant("evt-1", "p1", "u1", "Avery"), db_path)
    upsert_participant(_participant("evt-2", "p2", "u2", "Maya"), db_path)

    names = [participant["name"] for participant in fetch_all("evt-1", db_path)]
    assert names == ["Avery"]
