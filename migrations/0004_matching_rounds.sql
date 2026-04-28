CREATE TABLE IF NOT EXISTS matching_rounds (
  round_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published',
  created_by_discord_user_id TEXT NOT NULL,
  participant_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  published_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_matching_rounds_event_published ON matching_rounds(event_id, published_at);

CREATE TABLE IF NOT EXISTS matching_round_suggestions (
  round_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  target_participant_id TEXT NOT NULL,
  target_discord_user_id TEXT NOT NULL,
  suggestions_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (round_id, target_participant_id),
  FOREIGN KEY (round_id) REFERENCES matching_rounds(round_id) ON DELETE CASCADE,
  FOREIGN KEY (target_participant_id) REFERENCES participants(participant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_matching_round_suggestions_target ON matching_round_suggestions(event_id, target_discord_user_id, round_id);
