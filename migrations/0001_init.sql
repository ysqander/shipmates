CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  organizer_discord_user_id TEXT NOT NULL,
  organizer_username TEXT NOT NULL,
  manageable_guilds_json TEXT NOT NULL DEFAULT '[]',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  organizer_discord_user_id TEXT NOT NULL,
  guild_id TEXT NOT NULL UNIQUE,
  guild_name TEXT NOT NULL,
  event_name TEXT NOT NULL,
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  matching_channel_id TEXT NOT NULL DEFAULT '',
  signup_open INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS event_tracks (
  event_id TEXT NOT NULL,
  track TEXT NOT NULL,
  PRIMARY KEY (event_id, track),
  FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS participants (
  participant_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  team_status TEXT NOT NULL DEFAULT 'looking',
  desired_role TEXT NOT NULL,
  strongest_skills_json TEXT NOT NULL DEFAULT '[]',
  can_ship_json TEXT NOT NULL DEFAULT '[]',
  goal_for_event TEXT NOT NULL,
  intensity_level TEXT NOT NULL,
  preferred_work_style_json TEXT NOT NULL DEFAULT '{}',
  availability_json TEXT NOT NULL DEFAULT '{}',
  bad_fit_team_description TEXT NOT NULL DEFAULT '',
  profile_confidence TEXT NOT NULL DEFAULT 'medium',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (event_id, discord_user_id),
  FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_participants_event_role ON participants(event_id, desired_role);
CREATE INDEX IF NOT EXISTS idx_participants_event_team_status ON participants(event_id, team_status);
CREATE INDEX IF NOT EXISTS idx_participants_event_user ON participants(event_id, discord_user_id);

CREATE TABLE IF NOT EXISTS participant_tracks (
  participant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  track TEXT NOT NULL,
  PRIMARY KEY (participant_id, track),
  FOREIGN KEY (participant_id) REFERENCES participants(participant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_participant_tracks_event_track ON participant_tracks(event_id, track);

CREATE TABLE IF NOT EXISTS participant_roles_to_avoid (
  participant_id TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (participant_id, role),
  FOREIGN KEY (participant_id) REFERENCES participants(participant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS participant_teammates_wanted (
  participant_id TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (participant_id, role),
  FOREIGN KEY (participant_id) REFERENCES participants(participant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_participant_teammates_wanted_role ON participant_teammates_wanted(role);

CREATE TABLE IF NOT EXISTS participant_proof_links (
  proof_link_id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL,
  url TEXT NOT NULL,
  link_type TEXT NOT NULL DEFAULT 'other',
  summary TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (participant_id) REFERENCES participants(participant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS signup_drafts (
  draft_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
  draft_json TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (event_id, discord_user_id),
  FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);
