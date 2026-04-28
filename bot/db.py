from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parents[1] / "data" / "dev_matchmaking.sqlite3"
DEFAULT_EVENT_ID = "dev-event"

JSON_FIELDS = (
    "track_interests",
    "roles_to_avoid",
    "strongest_skills",
    "can_ship",
    "preferred_work_style",
    "availability",
    "teammates_wanted",
    "proof_links",
)

EVENTS_SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  organizer_discord_user_id TEXT NOT NULL,
  guild_id TEXT NOT NULL UNIQUE,
  guild_name TEXT NOT NULL,
  event_name TEXT NOT NULL,
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  tracks TEXT NOT NULL DEFAULT '[]',
  matching_channel_id TEXT NOT NULL DEFAULT '',
  signup_open INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""

PARTICIPANTS_SCHEMA = """
CREATE TABLE IF NOT EXISTS participants (
  participant_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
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
  profile_confidence TEXT NOT NULL DEFAULT 'medium',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(event_id, discord_user_id),
  FOREIGN KEY(event_id) REFERENCES events(event_id) ON DELETE CASCADE
);
"""


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    target = db_path or DB_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(target)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Path | None = None) -> None:
    with get_connection(db_path) as conn:
        conn.execute("PRAGMA foreign_keys = OFF")
        conn.executescript(EVENTS_SCHEMA)
        _ensure_default_event(conn)
        _migrate_participants(conn)
        conn.execute("PRAGMA foreign_keys = ON")


def _ensure_default_event(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        INSERT INTO events (
          event_id, organizer_discord_user_id, guild_id, guild_name, event_name,
          start_date, end_date, timezone, tracks, matching_channel_id, signup_open
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(event_id) DO NOTHING
        """,
        (
            DEFAULT_EVENT_ID,
            "dev-organizer",
            "dev-guild",
            "Development Server",
            "Development Hackathon",
            "",
            "",
            "UTC",
            json.dumps(["voice_ai", "developer_tools", "education", "healthcare", "ai"]),
            "",
            1,
        ),
    )


def _migrate_participants(conn: sqlite3.Connection) -> None:
    table = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'participants'"
    ).fetchone()
    if not table:
        conn.executescript(PARTICIPANTS_SCHEMA)
        return

    columns = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(participants)").fetchall()
    }
    create_sql = table["sql"] or ""
    needs_rebuild = "event_id" not in columns or "discord_user_id TEXT UNIQUE" in create_sql
    if not needs_rebuild:
        return

    conn.execute("ALTER TABLE participants RENAME TO participants_legacy")
    conn.executescript(PARTICIPANTS_SCHEMA)

    legacy_columns = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(participants_legacy)").fetchall()
    }
    select_parts = []
    for column in (
        "participant_id",
        "discord_user_id",
        "name",
        "team_status",
        "track_interests",
        "desired_role",
        "roles_to_avoid",
        "strongest_skills",
        "can_ship",
        "goal_for_event",
        "intensity_level",
        "preferred_work_style",
        "availability",
        "teammates_wanted",
        "bad_fit_team_description",
        "proof_links",
        "profile_confidence",
        "created_at",
        "updated_at",
    ):
        if column in legacy_columns:
            select_parts.append(column)
        elif column in JSON_FIELDS:
            select_parts.append(f"'[]' AS {column}")
        elif column == "preferred_work_style":
            select_parts.append("'{}' AS preferred_work_style")
        elif column in {"team_status", "profile_confidence"}:
            select_parts.append(f"'medium' AS {column}" if column == "profile_confidence" else f"'looking' AS {column}")
        else:
            select_parts.append(f"'' AS {column}")

    conn.execute(
        f"""
        INSERT OR IGNORE INTO participants (
          participant_id, event_id, discord_user_id, name, team_status, track_interests,
          desired_role, roles_to_avoid, strongest_skills, can_ship, goal_for_event,
          intensity_level, preferred_work_style, availability, teammates_wanted,
          bad_fit_team_description, proof_links, profile_confidence, created_at, updated_at
        )
        SELECT
          participant_id,
          ? AS event_id,
          {", ".join(select_parts[1:])}
        FROM participants_legacy
        WHERE discord_user_id IS NOT NULL AND discord_user_id != ''
        """,
        (DEFAULT_EVENT_ID,),
    )
    conn.execute("DROP TABLE participants_legacy")


def _json_dumps(value: Any, default: Any) -> str:
    return json.dumps(value if value is not None else default)


def _parse_json_field(value: str | None, default: Any) -> Any:
    if not value:
        return default
    try:
        return json.loads(value)
    except json.JSONDecodeError:
        return default


def _parse_event(row: sqlite3.Row) -> dict[str, Any]:
    item = dict(row)
    item["tracks"] = _parse_json_field(item.get("tracks"), [])
    item["signup_open"] = bool(item.get("signup_open"))
    return item


def _parse_participant(row: sqlite3.Row) -> dict[str, Any]:
    item = dict(row)
    for field in JSON_FIELDS:
        item[field] = _parse_json_field(item.get(field), {} if field in {"preferred_work_style", "availability"} else [])
    return item


def upsert_event(payload: dict[str, Any], db_path: Path | None = None) -> None:
    normalized = {
        "event_id": payload["event_id"],
        "organizer_discord_user_id": payload["organizer_discord_user_id"],
        "guild_id": payload["guild_id"],
        "guild_name": payload.get("guild_name", ""),
        "event_name": payload["event_name"],
        "start_date": payload.get("start_date", ""),
        "end_date": payload.get("end_date", ""),
        "timezone": payload.get("timezone", "UTC"),
        "tracks": _json_dumps(payload.get("tracks", []), []),
        "matching_channel_id": payload.get("matching_channel_id", ""),
        "signup_open": 1 if payload.get("signup_open", True) else 0,
    }
    query = """
    INSERT INTO events (
      event_id, organizer_discord_user_id, guild_id, guild_name, event_name,
      start_date, end_date, timezone, tracks, matching_channel_id, signup_open
    ) VALUES (
      :event_id, :organizer_discord_user_id, :guild_id, :guild_name, :event_name,
      :start_date, :end_date, :timezone, :tracks, :matching_channel_id, :signup_open
    )
    ON CONFLICT(event_id) DO UPDATE SET
      organizer_discord_user_id=excluded.organizer_discord_user_id,
      guild_id=excluded.guild_id,
      guild_name=excluded.guild_name,
      event_name=excluded.event_name,
      start_date=excluded.start_date,
      end_date=excluded.end_date,
      timezone=excluded.timezone,
      tracks=excluded.tracks,
      matching_channel_id=excluded.matching_channel_id,
      signup_open=excluded.signup_open,
      updated_at=CURRENT_TIMESTAMP
    """
    with get_connection(db_path) as conn:
        conn.execute(query, normalized)


def fetch_event(event_id: str, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM events WHERE event_id = ?", (event_id,)).fetchone()
    return _parse_event(row) if row else None


def fetch_event_by_guild(guild_id: str, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM events WHERE guild_id = ?", (str(guild_id),)).fetchone()
    return _parse_event(row) if row else None


def fetch_events_for_organizer(
    organizer_discord_user_id: str, db_path: Path | None = None
) -> list[dict[str, Any]]:
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM events WHERE organizer_discord_user_id = ? ORDER BY created_at DESC",
            (str(organizer_discord_user_id),),
        ).fetchall()
    return [_parse_event(row) for row in rows]


def count_participants(event_id: str, db_path: Path | None = None) -> int:
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS count FROM participants WHERE event_id = ?",
            (event_id,),
        ).fetchone()
    return int(row["count"] if row else 0)


def upsert_participant(payload: dict[str, Any], db_path: Path | None = None) -> None:
    event_id = payload.get("event_id") or DEFAULT_EVENT_ID
    normalized = {
        "participant_id": payload["participant_id"],
        "event_id": event_id,
        "discord_user_id": str(payload.get("discord_user_id", "")),
        "name": payload["name"],
        "team_status": payload.get("team_status", "looking"),
        "track_interests": _json_dumps(payload.get("track_interests", []), []),
        "desired_role": payload["desired_role"],
        "roles_to_avoid": _json_dumps(payload.get("roles_to_avoid", []), []),
        "strongest_skills": _json_dumps(payload.get("strongest_skills", []), []),
        "can_ship": _json_dumps(payload.get("what_can_you_ship_this_weekend", payload.get("can_ship", [])), []),
        "goal_for_event": payload["goal_for_event"],
        "intensity_level": payload["intensity_level"],
        "preferred_work_style": _json_dumps(payload.get("preferred_work_style", {}), {}),
        "availability": _json_dumps(payload.get("availability", {}), {}),
        "teammates_wanted": _json_dumps(payload.get("teammates_wanted", []), []),
        "bad_fit_team_description": payload.get("bad_fit_team_description", ""),
        "proof_links": _json_dumps(payload.get("proof_links", []), []),
        "profile_confidence": payload.get("profile_confidence", "medium"),
    }

    if normalized["discord_user_id"]:
        with get_connection(db_path) as conn:
            existing = conn.execute(
                "SELECT participant_id FROM participants WHERE event_id = ? AND discord_user_id = ?",
                (normalized["event_id"], normalized["discord_user_id"]),
            ).fetchone()
        if existing:
            normalized["participant_id"] = existing["participant_id"]

    query = """
    INSERT INTO participants (
      participant_id, event_id, discord_user_id, name, team_status, track_interests,
      desired_role, roles_to_avoid, strongest_skills, can_ship, goal_for_event,
      intensity_level, preferred_work_style, availability, teammates_wanted,
      bad_fit_team_description, proof_links, profile_confidence
    ) VALUES (
      :participant_id, :event_id, :discord_user_id, :name, :team_status, :track_interests,
      :desired_role, :roles_to_avoid, :strongest_skills, :can_ship, :goal_for_event,
      :intensity_level, :preferred_work_style, :availability, :teammates_wanted,
      :bad_fit_team_description, :proof_links, :profile_confidence
    )
    ON CONFLICT(participant_id) DO UPDATE SET
      event_id=excluded.event_id,
      discord_user_id=excluded.discord_user_id,
      name=excluded.name,
      team_status=excluded.team_status,
      track_interests=excluded.track_interests,
      desired_role=excluded.desired_role,
      roles_to_avoid=excluded.roles_to_avoid,
      strongest_skills=excluded.strongest_skills,
      can_ship=excluded.can_ship,
      goal_for_event=excluded.goal_for_event,
      intensity_level=excluded.intensity_level,
      preferred_work_style=excluded.preferred_work_style,
      availability=excluded.availability,
      teammates_wanted=excluded.teammates_wanted,
      bad_fit_team_description=excluded.bad_fit_team_description,
      proof_links=excluded.proof_links,
      profile_confidence=excluded.profile_confidence,
      updated_at=CURRENT_TIMESTAMP
    """
    with get_connection(db_path) as conn:
        conn.execute(query, normalized)


def fetch_all(event_id: str | None = None, db_path: Path | None = None) -> list[dict[str, Any]]:
    query = "SELECT * FROM participants"
    params: tuple[str, ...] = ()
    if event_id:
        query += " WHERE event_id = ?"
        params = (event_id,)
    with get_connection(db_path) as conn:
        rows = conn.execute(query, params).fetchall()
    return [_parse_participant(row) for row in rows]


def fetch_by_discord_user(
    discord_user_id: str,
    event_id: str | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    if event_id:
        query = "SELECT * FROM participants WHERE event_id = ? AND discord_user_id = ?"
        params = (event_id, str(discord_user_id))
    else:
        query = "SELECT * FROM participants WHERE discord_user_id = ? ORDER BY updated_at DESC LIMIT 1"
        params = (str(discord_user_id),)
    with get_connection(db_path) as conn:
        row = conn.execute(query, params).fetchone()
    return _parse_participant(row) if row else None
