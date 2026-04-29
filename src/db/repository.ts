import type { EventRecord, MatchingRound, OrganizerSession, Participant, ProofLink, SignupDraft, TeamMatchResult } from "../types";

const SESSION_TTL_SECONDS = 60 * 60 * 12;
const DRAFT_TTL_SECONDS = 60 * 60;

type EventRow = {
  event_id: string;
  organizer_discord_user_id: string;
  guild_id: string;
  guild_name: string;
  event_name: string;
  event_format?: string;
  start_date: string;
  end_date: string;
  timezone: string;
  matching_channel_id: string;
  matching_channel_name?: string;
  signup_open: number;
};

type ParticipantRow = {
  participant_id: string;
  event_id: string;
  discord_user_id: string;
  name: string;
  team_status: string;
  desired_role: string;
  strongest_skills_json: string;
  can_ship_json: string;
  previous_builds_json?: string;
  domain_expertise?: string;
  goal_for_event: string;
  intensity_level: string;
  ai_workflow?: string;
  preferred_work_style_json: string;
  availability_json: string;
  bad_fit_team_description: string;
  profile_confidence: string;
};

type SessionRow = {
  session_id: string;
  organizer_discord_user_id: string;
  organizer_username: string;
  manageable_guilds_json: string;
  expires_at: number;
};

type MatchingRoundRow = {
  round_id: string;
  event_id: string;
  status: "published";
  created_by_discord_user_id: string;
  participant_count: number;
  created_at: number;
  published_at: number;
};

type MatchingRoundSuggestionRow = {
  suggestions_json: string;
  round_id: string;
  published_at: number;
};

type CreateEventInput = Omit<EventRecord, "eventId" | "matchingChannelName"> & {
  matchingChannelName?: string;
};

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function safeJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function randomId(prefix: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const body = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${body}`;
}

async function eventTracks(db: D1Database, eventId: string): Promise<string[]> {
  const rows = await db
    .prepare("SELECT track FROM event_tracks WHERE event_id = ? ORDER BY track")
    .bind(eventId)
    .all<{ track: string }>();
  return rows.results.map((row) => row.track);
}

async function participantValues(db: D1Database, table: string, column: string, participantId: string): Promise<string[]> {
  const rows = await db.prepare(`SELECT ${column} AS value FROM ${table} WHERE participant_id = ?`).bind(participantId).all<{ value: string }>();
  return rows.results.map((row) => row.value);
}

async function participantProofLinks(db: D1Database, participantId: string): Promise<ProofLink[]> {
  const rows = await db
    .prepare("SELECT url, link_type AS type, summary FROM participant_proof_links WHERE participant_id = ?")
    .bind(participantId)
    .all<ProofLink>();
  return rows.results;
}

async function parseEvent(db: D1Database, row: EventRow): Promise<EventRecord> {
  return {
    eventId: row.event_id,
    organizerDiscordUserId: row.organizer_discord_user_id,
    guildId: row.guild_id,
    guildName: row.guild_name,
    eventName: row.event_name,
    eventFormat: row.event_format === "in_person" || row.event_format === "hybrid" ? row.event_format : "online",
    startDate: row.start_date,
    endDate: row.end_date,
    timezone: row.timezone,
    matchingChannelId: row.matching_channel_id,
    matchingChannelName: row.matching_channel_name || "matchmaking",
    signupOpen: Boolean(row.signup_open),
    tracks: await eventTracks(db, row.event_id)
  };
}

async function parseParticipant(db: D1Database, row: ParticipantRow): Promise<Participant> {
  return {
    participant_id: row.participant_id,
    event_id: row.event_id,
    discord_user_id: row.discord_user_id,
    name: row.name,
    team_status: row.team_status,
    track_interests: await participantValues(db, "participant_tracks", "track", row.participant_id),
    desired_role: row.desired_role,
    roles_to_avoid: await participantValues(db, "participant_roles_to_avoid", "role", row.participant_id),
    strongest_skills: safeJson<string[]>(row.strongest_skills_json, []),
    can_ship: safeJson<string[]>(row.can_ship_json, []),
    previous_builds: safeJson<string[]>(row.previous_builds_json, []),
    domain_expertise: row.domain_expertise || "",
    goal_for_event: row.goal_for_event,
    intensity_level: row.intensity_level,
    ai_workflow: row.ai_workflow || "ai_native_prototyper",
    preferred_work_style: safeJson(row.preferred_work_style_json, {
      speed_vs_quality: "balanced",
      decision_style: "consensus",
      communication_style: "frequent_sync"
    }),
    availability: safeJson(row.availability_json, { full_event: false, hours_available: 0 }),
    teammates_wanted: await participantValues(db, "participant_teammates_wanted", "role", row.participant_id),
    bad_fit_team_description: row.bad_fit_team_description,
    proof_links: await participantProofLinks(db, row.participant_id),
    profile_confidence: row.profile_confidence
  };
}

function parseMatchingRound(row: MatchingRoundRow): MatchingRound {
  return {
    roundId: row.round_id,
    eventId: row.event_id,
    status: row.status,
    createdByDiscordUserId: row.created_by_discord_user_id,
    participantCount: row.participant_count,
    createdAt: row.created_at,
    publishedAt: row.published_at
  };
}

export async function createSession(
  db: D1Database,
  session: Omit<OrganizerSession, "sessionId" | "expiresAt">
): Promise<string> {
  const sessionId = randomId("sess");
  const expiresAt = nowSeconds() + SESSION_TTL_SECONDS;
  await db
    .prepare(
      "INSERT INTO sessions (session_id, organizer_discord_user_id, organizer_username, manageable_guilds_json, expires_at) VALUES (?, ?, ?, ?, ?)"
    )
    .bind(
      sessionId,
      session.organizerDiscordUserId,
      session.organizerUsername,
      JSON.stringify(session.manageableGuilds),
      expiresAt
    )
    .run();
  return sessionId;
}

export async function getSession(db: D1Database, sessionId: string | undefined): Promise<OrganizerSession | null> {
  if (!sessionId) return null;
  const row = await db
    .prepare("SELECT * FROM sessions WHERE session_id = ? AND expires_at > ?")
    .bind(sessionId, nowSeconds())
    .first<SessionRow>();
  if (!row) return null;
  return {
    sessionId: row.session_id,
    organizerDiscordUserId: row.organizer_discord_user_id,
    organizerUsername: row.organizer_username,
    manageableGuilds: safeJson(row.manageable_guilds_json, []),
    expiresAt: row.expires_at
  };
}

export async function createEvent(
  db: D1Database,
  input: CreateEventInput
): Promise<string> {
  const eventId = randomId("evt");
  await db
    .prepare(
      `INSERT INTO events (
        event_id, organizer_discord_user_id, guild_id, guild_name, event_name,
        event_format, start_date, end_date, timezone, matching_channel_id, matching_channel_name, signup_open
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET
        organizer_discord_user_id = excluded.organizer_discord_user_id,
        guild_name = excluded.guild_name,
        event_name = excluded.event_name,
        event_format = excluded.event_format,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        timezone = excluded.timezone,
        matching_channel_id = excluded.matching_channel_id,
        matching_channel_name = excluded.matching_channel_name,
        signup_open = excluded.signup_open,
        updated_at = unixepoch()`
    )
    .bind(
      eventId,
      input.organizerDiscordUserId,
      input.guildId,
      input.guildName,
      input.eventName,
      input.eventFormat,
      input.startDate,
      input.endDate,
      input.timezone,
      input.matchingChannelId,
      input.matchingChannelName || "matchmaking",
      input.signupOpen ? 1 : 0
    )
    .run();

  const current = await getEventByGuild(db, input.guildId);
  const savedEventId = current?.eventId ?? eventId;
  await db.prepare("DELETE FROM event_tracks WHERE event_id = ?").bind(savedEventId).run();
  for (const track of input.tracks) {
    await db.prepare("INSERT OR IGNORE INTO event_tracks (event_id, track) VALUES (?, ?)").bind(savedEventId, track).run();
  }
  return savedEventId;
}

export async function getEventsForOrganizer(db: D1Database, organizerDiscordUserId: string): Promise<EventRecord[]> {
  const rows = await db
    .prepare("SELECT * FROM events WHERE organizer_discord_user_id = ? ORDER BY created_at DESC")
    .bind(organizerDiscordUserId)
    .all<EventRow>();
  return Promise.all(rows.results.map((row) => parseEvent(db, row)));
}

export async function getEvent(db: D1Database, eventId: string): Promise<EventRecord | null> {
  const row = await db.prepare("SELECT * FROM events WHERE event_id = ?").bind(eventId).first<EventRow>();
  return row ? parseEvent(db, row) : null;
}

export async function getEventByGuild(db: D1Database, guildId: string): Promise<EventRecord | null> {
  const row = await db.prepare("SELECT * FROM events WHERE guild_id = ?").bind(guildId).first<EventRow>();
  return row ? parseEvent(db, row) : null;
}

export async function updateEventSetup(
  db: D1Database,
  eventId: string,
  input: {
    matchingChannelName: string;
    matchingChannelId: string;
    signupOpen: boolean;
    tracks: string[];
  }
): Promise<void> {
  await db
    .prepare(
      `UPDATE events
       SET matching_channel_name = ?,
           matching_channel_id = ?,
           signup_open = ?,
           updated_at = unixepoch()
       WHERE event_id = ?`
    )
    .bind(input.matchingChannelName, input.matchingChannelId, input.signupOpen ? 1 : 0, eventId)
    .run();
  await db.prepare("DELETE FROM event_tracks WHERE event_id = ?").bind(eventId).run();
  for (const track of input.tracks) {
    await db.prepare("INSERT OR IGNORE INTO event_tracks (event_id, track) VALUES (?, ?)").bind(eventId, track).run();
  }
}

export async function bindEventMatchingChannel(db: D1Database, eventId: string, channelId: string): Promise<void> {
  await db.prepare("UPDATE events SET matching_channel_id = ?, updated_at = unixepoch() WHERE event_id = ?").bind(channelId, eventId).run();
}

export async function countParticipants(db: D1Database, eventId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM participants WHERE event_id = ?")
    .bind(eventId)
    .first<{ count: number }>();
  return Number(row?.count ?? 0);
}

export async function listParticipants(db: D1Database, eventId: string): Promise<Participant[]> {
  const rows = await db
    .prepare("SELECT * FROM participants WHERE event_id = ? AND team_status != 'full' ORDER BY name ASC, participant_id ASC")
    .bind(eventId)
    .all<ParticipantRow>();
  return Promise.all(rows.results.map((row) => parseParticipant(db, row)));
}

export async function saveDraft(db: D1Database, eventId: string, discordUserId: string, draft: SignupDraft): Promise<string> {
  const draftId = draft.draft_id || randomId("draft");
  await db
    .prepare(
      `INSERT INTO signup_drafts (draft_id, event_id, discord_user_id, draft_json, expires_at, updated_at)
       VALUES (?, ?, ?, ?, ?, unixepoch())
       ON CONFLICT(event_id, discord_user_id) DO UPDATE SET
         draft_id = excluded.draft_id,
         draft_json = excluded.draft_json,
         expires_at = excluded.expires_at,
         updated_at = unixepoch()`
    )
    .bind(draftId, eventId, discordUserId, JSON.stringify({ ...draft, draft_id: draftId }), nowSeconds() + DRAFT_TTL_SECONDS)
    .run();
  return draftId;
}

export async function getDraft(db: D1Database, eventId: string, discordUserId: string): Promise<SignupDraft | null> {
  const row = await db
    .prepare("SELECT draft_json FROM signup_drafts WHERE event_id = ? AND discord_user_id = ? AND expires_at > ?")
    .bind(eventId, discordUserId, nowSeconds())
    .first<{ draft_json: string }>();
  return row ? safeJson<SignupDraft>(row.draft_json, {}) : null;
}

export async function deleteDraft(db: D1Database, eventId: string, discordUserId: string): Promise<void> {
  await db.prepare("DELETE FROM signup_drafts WHERE event_id = ? AND discord_user_id = ?").bind(eventId, discordUserId).run();
}

export async function upsertParticipant(db: D1Database, participant: Participant): Promise<void> {
  const existing = await getParticipantByDiscordUser(db, participant.event_id, participant.discord_user_id);
  const participantId = existing?.participant_id ?? participant.participant_id ?? randomId("part");
  await db
    .prepare(
      `INSERT INTO participants (
        participant_id, event_id, discord_user_id, name, team_status, desired_role,
        strongest_skills_json, can_ship_json, previous_builds_json, domain_expertise,
        goal_for_event, intensity_level, ai_workflow,
        preferred_work_style_json, availability_json, bad_fit_team_description, profile_confidence
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(event_id, discord_user_id) DO UPDATE SET
        name = excluded.name,
        team_status = excluded.team_status,
        desired_role = excluded.desired_role,
        strongest_skills_json = excluded.strongest_skills_json,
        can_ship_json = excluded.can_ship_json,
        previous_builds_json = excluded.previous_builds_json,
        domain_expertise = excluded.domain_expertise,
        goal_for_event = excluded.goal_for_event,
        intensity_level = excluded.intensity_level,
        ai_workflow = excluded.ai_workflow,
        preferred_work_style_json = excluded.preferred_work_style_json,
        availability_json = excluded.availability_json,
        bad_fit_team_description = excluded.bad_fit_team_description,
        profile_confidence = excluded.profile_confidence,
        updated_at = unixepoch()`
    )
    .bind(
      participantId,
      participant.event_id,
      participant.discord_user_id,
      participant.name,
      participant.team_status,
      participant.desired_role,
      JSON.stringify(participant.strongest_skills),
      JSON.stringify(participant.can_ship),
      JSON.stringify(participant.previous_builds),
      participant.domain_expertise,
      participant.goal_for_event,
      participant.intensity_level,
      participant.ai_workflow,
      JSON.stringify(participant.preferred_work_style),
      JSON.stringify(participant.availability),
      participant.bad_fit_team_description,
      participant.profile_confidence
    )
    .run();

  await db.prepare("DELETE FROM participant_tracks WHERE participant_id = ?").bind(participantId).run();
  await db.prepare("DELETE FROM participant_roles_to_avoid WHERE participant_id = ?").bind(participantId).run();
  await db.prepare("DELETE FROM participant_teammates_wanted WHERE participant_id = ?").bind(participantId).run();
  await db.prepare("DELETE FROM participant_proof_links WHERE participant_id = ?").bind(participantId).run();

  for (const track of participant.track_interests) {
    await db
      .prepare("INSERT OR IGNORE INTO participant_tracks (participant_id, event_id, track) VALUES (?, ?, ?)")
      .bind(participantId, participant.event_id, track)
      .run();
  }
  for (const role of participant.roles_to_avoid) {
    await db.prepare("INSERT OR IGNORE INTO participant_roles_to_avoid (participant_id, role) VALUES (?, ?)").bind(participantId, role).run();
  }
  for (const role of participant.teammates_wanted) {
    await db.prepare("INSERT OR IGNORE INTO participant_teammates_wanted (participant_id, role) VALUES (?, ?)").bind(participantId, role).run();
  }
  for (const [index, link] of participant.proof_links.entries()) {
    await db
      .prepare("INSERT INTO participant_proof_links (proof_link_id, participant_id, url, link_type, summary) VALUES (?, ?, ?, ?, ?)")
      .bind(`${participantId}_proof_${index}`, participantId, link.url, link.type, link.summary)
      .run();
  }
}

export async function getParticipantByDiscordUser(
  db: D1Database,
  eventId: string,
  discordUserId: string
): Promise<Participant | null> {
  const row = await db
    .prepare("SELECT * FROM participants WHERE event_id = ? AND discord_user_id = ?")
    .bind(eventId, discordUserId)
    .first<ParticipantRow>();
  return row ? parseParticipant(db, row) : null;
}

export async function candidateParticipants(db: D1Database, eventId: string, target: Participant): Promise<Participant[]> {
  const rows = await db
    .prepare(
      `SELECT p.*
       FROM participants p
       WHERE p.event_id = ?
         AND p.participant_id != ?
         AND p.team_status != 'full'
       ORDER BY p.name ASC, p.participant_id ASC`
    )
    .bind(eventId, target.participant_id)
    .all<ParticipantRow>();
  return Promise.all(rows.results.map((row) => parseParticipant(db, row)));
}

export async function createMatchingRound(
  db: D1Database,
  eventId: string,
  createdByDiscordUserId: string,
  participantCount: number
): Promise<MatchingRound> {
  const roundId = randomId("round");
  const timestamp = nowSeconds();
  await db
    .prepare(
      `INSERT INTO matching_rounds (
        round_id, event_id, status, created_by_discord_user_id, participant_count, created_at, published_at
      ) VALUES (?, ?, 'published', ?, ?, ?, ?)`
    )
    .bind(roundId, eventId, createdByDiscordUserId, participantCount, timestamp, timestamp)
    .run();
  return {
    roundId,
    eventId,
    status: "published",
    createdByDiscordUserId,
    participantCount,
    createdAt: timestamp,
    publishedAt: timestamp
  };
}

export async function saveMatchingRoundSuggestion(
  db: D1Database,
  roundId: string,
  eventId: string,
  target: Participant,
  suggestions: TeamMatchResult[]
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO matching_round_suggestions (
        round_id, event_id, target_participant_id, target_discord_user_id, suggestions_json
      ) VALUES (?, ?, ?, ?, ?)`
    )
    .bind(roundId, eventId, target.participant_id, target.discord_user_id, JSON.stringify(suggestions))
    .run();
}

export async function getLatestMatchingRound(db: D1Database, eventId: string): Promise<MatchingRound | null> {
  const row = await db
    .prepare("SELECT * FROM matching_rounds WHERE event_id = ? ORDER BY published_at DESC, created_at DESC LIMIT 1")
    .bind(eventId)
    .first<MatchingRoundRow>();
  return row ? parseMatchingRound(row) : null;
}

export async function getLatestPublishedSuggestions(
  db: D1Database,
  eventId: string,
  discordUserId: string
): Promise<{ round: MatchingRound; suggestions: TeamMatchResult[] } | null> {
  const row = await db
    .prepare(
      `SELECT s.suggestions_json, r.round_id, r.published_at
       FROM matching_round_suggestions s
       JOIN matching_rounds r ON r.round_id = s.round_id
       WHERE s.event_id = ?
         AND s.target_discord_user_id = ?
         AND r.status = 'published'
       ORDER BY r.published_at DESC, r.created_at DESC
       LIMIT 1`
    )
    .bind(eventId, discordUserId)
    .first<MatchingRoundSuggestionRow>();
  if (!row) return null;
  const round = await getLatestMatchingRound(db, eventId);
  if (!round || round.roundId !== row.round_id) return null;
  return { round, suggestions: safeJson<TeamMatchResult[]>(row.suggestions_json, []) };
}
