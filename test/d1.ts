type Row = Record<string, any>;

class Statement {
  private values: any[] = [];

  constructor(private readonly db: TestD1Database, private readonly sql: string) {}

  bind(...values: any[]): Statement {
    this.values = values;
    return this;
  }

  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.query(this.sql, this.values) as T[] };
  }

  async first<T>(): Promise<T | null> {
    return (this.db.query(this.sql, this.values)[0] as T | undefined) ?? null;
  }

  async run(): Promise<{ success: boolean }> {
    this.db.execute(this.sql, this.values);
    return { success: true };
  }
}

export class TestD1Database {
  sessions: Row[] = [];
  events: Row[] = [];
  eventTracks: Row[] = [];
  participants: Row[] = [];
  participantTracks: Row[] = [];
  rolesToAvoid: Row[] = [];
  teammatesWanted: Row[] = [];
  proofLinks: Row[] = [];
  drafts: Row[] = [];

  prepare(sql: string): Statement {
    return new Statement(this, sql);
  }

  query(sql: string, values: any[]): Row[] {
    if (sql.includes("FROM sessions")) {
      return this.sessions.filter((row) => row.session_id === values[0] && row.expires_at > values[1]);
    }
    if (sql.includes("FROM events WHERE organizer_discord_user_id")) {
      return this.events.filter((row) => row.organizer_discord_user_id === values[0]);
    }
    if (sql.includes("FROM events WHERE event_id")) {
      return this.events.filter((row) => row.event_id === values[0]);
    }
    if (sql.includes("FROM events WHERE guild_id")) {
      return this.events.filter((row) => row.guild_id === values[0]);
    }
    if (sql.includes("FROM event_tracks")) {
      return this.eventTracks.filter((row) => row.event_id === values[0]).sort((a, b) => a.track.localeCompare(b.track));
    }
    if (sql.includes("COUNT(*) AS count FROM participants")) {
      return [{ count: this.participants.filter((row) => row.event_id === values[0]).length }];
    }
    if (sql.includes("FROM participants WHERE event_id = ? AND discord_user_id = ?")) {
      return this.participants.filter((row) => row.event_id === values[0] && row.discord_user_id === values[1]);
    }
    if (sql.includes("SELECT DISTINCT p.*")) {
      const [eventId, participantId, ...signals] = values;
      const desiredRole = signals.at(-1);
      const trackSignals = new Set(signals.slice(0, -1));
      return this.participants.filter((row) => {
        if (row.event_id !== eventId || row.participant_id === participantId || row.team_status === "full") return false;
        const tracks = this.participantTracks.filter((track) => track.participant_id === row.participant_id).map((track) => track.track);
        const wanted = this.teammatesWanted.filter((role) => role.participant_id === row.participant_id).map((role) => role.role);
        return tracks.some((track) => trackSignals.has(track)) || trackSignals.has(row.desired_role) || wanted.includes(desiredRole);
      });
    }
    if (sql.includes("FROM participant_tracks")) {
      return this.participantTracks.filter((row) => row.participant_id === values[0]).map((row) => ({ value: row.track }));
    }
    if (sql.includes("FROM participant_roles_to_avoid")) {
      return this.rolesToAvoid.filter((row) => row.participant_id === values[0]).map((row) => ({ value: row.role }));
    }
    if (sql.includes("FROM participant_teammates_wanted")) {
      return this.teammatesWanted.filter((row) => row.participant_id === values[0]).map((row) => ({ value: row.role }));
    }
    if (sql.includes("FROM participant_proof_links")) {
      return this.proofLinks.filter((row) => row.participant_id === values[0]).map((row) => ({
        url: row.url,
        type: row.link_type,
        summary: row.summary
      }));
    }
    if (sql.includes("FROM signup_drafts")) {
      return this.drafts.filter((row) => row.event_id === values[0] && row.discord_user_id === values[1] && row.expires_at > values[2]);
    }
    return [];
  }

  execute(sql: string, values: any[]): void {
    if (sql.startsWith("INSERT INTO sessions")) {
      this.sessions.push({
        session_id: values[0],
        organizer_discord_user_id: values[1],
        organizer_username: values[2],
        manageable_guilds_json: values[3],
        expires_at: values[4]
      });
      return;
    }
    if (sql.includes("INSERT INTO events")) {
      const row = {
        event_id: values[0],
        organizer_discord_user_id: values[1],
        guild_id: values[2],
        guild_name: values[3],
        event_name: values[4],
        start_date: values[5],
        end_date: values[6],
        timezone: values[7],
        matching_channel_id: values[8],
        signup_open: values[9]
      };
      const existing = this.events.find((event) => event.guild_id === row.guild_id);
      if (existing) Object.assign(existing, row, { event_id: existing.event_id });
      else this.events.push(row);
      return;
    }
    if (sql.startsWith("DELETE FROM event_tracks")) {
      this.eventTracks = this.eventTracks.filter((row) => row.event_id !== values[0]);
      return;
    }
    if (sql.startsWith("INSERT OR IGNORE INTO event_tracks")) {
      if (!this.eventTracks.some((row) => row.event_id === values[0] && row.track === values[1])) {
        this.eventTracks.push({ event_id: values[0], track: values[1] });
      }
      return;
    }
    if (sql.includes("INSERT INTO participants")) {
      const row = {
        participant_id: values[0],
        event_id: values[1],
        discord_user_id: values[2],
        name: values[3],
        team_status: values[4],
        desired_role: values[5],
        strongest_skills_json: values[6],
        can_ship_json: values[7],
        goal_for_event: values[8],
        intensity_level: values[9],
        preferred_work_style_json: values[10],
        availability_json: values[11],
        bad_fit_team_description: values[12],
        profile_confidence: values[13]
      };
      const existing = this.participants.find((participant) => participant.event_id === row.event_id && participant.discord_user_id === row.discord_user_id);
      if (existing) Object.assign(existing, row, { participant_id: existing.participant_id });
      else this.participants.push(row);
      return;
    }
    if (sql.startsWith("DELETE FROM participant_tracks")) this.participantTracks = this.participantTracks.filter((row) => row.participant_id !== values[0]);
    if (sql.startsWith("DELETE FROM participant_roles_to_avoid")) this.rolesToAvoid = this.rolesToAvoid.filter((row) => row.participant_id !== values[0]);
    if (sql.startsWith("DELETE FROM participant_teammates_wanted")) this.teammatesWanted = this.teammatesWanted.filter((row) => row.participant_id !== values[0]);
    if (sql.startsWith("DELETE FROM participant_proof_links")) this.proofLinks = this.proofLinks.filter((row) => row.participant_id !== values[0]);
    if (sql.startsWith("INSERT OR IGNORE INTO participant_tracks")) this.participantTracks.push({ participant_id: values[0], event_id: values[1], track: values[2] });
    if (sql.startsWith("INSERT OR IGNORE INTO participant_roles_to_avoid")) this.rolesToAvoid.push({ participant_id: values[0], role: values[1] });
    if (sql.startsWith("INSERT OR IGNORE INTO participant_teammates_wanted")) this.teammatesWanted.push({ participant_id: values[0], role: values[1] });
    if (sql.startsWith("INSERT INTO participant_proof_links")) {
      this.proofLinks.push({ proof_link_id: values[0], participant_id: values[1], url: values[2], link_type: values[3], summary: values[4] });
    }
    if (sql.includes("INSERT INTO signup_drafts")) {
      const row = { draft_id: values[0], event_id: values[1], discord_user_id: values[2], draft_json: values[3], expires_at: values[4] };
      const existing = this.drafts.find((draft) => draft.event_id === row.event_id && draft.discord_user_id === row.discord_user_id);
      if (existing) Object.assign(existing, row);
      else this.drafts.push(row);
    }
    if (sql.startsWith("DELETE FROM signup_drafts")) {
      this.drafts = this.drafts.filter((row) => row.event_id !== values[0] || row.discord_user_id !== values[1]);
    }
  }
}
