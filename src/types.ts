export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  DISCORD_APPLICATION_ID: string;
  DISCORD_PUBLIC_KEY: string;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  DISCORD_REDIRECT_URI: string;
  COOKIE_SECRET: string;
};

export type EventRecord = {
  eventId: string;
  organizerDiscordUserId: string;
  guildId: string;
  guildName: string;
  eventName: string;
  eventFormat: "online" | "in_person" | "hybrid";
  startDate: string;
  endDate: string;
  timezone: string;
  matchingChannelId: string;
  matchingChannelName: string;
  signupOpen: boolean;
  tracks: string[];
};

export type ProofLink = {
  url: string;
  type: string;
  summary: string;
};

export type WorkStyle = {
  speed_vs_quality: string;
  decision_style: string;
  communication_style: string;
};

export type Availability = {
  full_event: boolean;
  hours_available: number;
  timezone?: string;
  working_hours?: string;
};

export type Participant = {
  participant_id: string;
  event_id: string;
  discord_user_id: string;
  name: string;
  team_status: string;
  track_interests: string[];
  desired_role: string;
  roles_to_avoid: string[];
  strongest_skills: string[];
  can_ship: string[];
  previous_builds: string[];
  domain_expertise: string;
  goal_for_event: string;
  intensity_level: string;
  ai_workflow: string;
  preferred_work_style: WorkStyle;
  availability: Availability;
  teammates_wanted: string[];
  bad_fit_team_description: string;
  proof_links: ProofLink[];
  profile_confidence: string;
};

export type SignupDraft = Partial<Participant> & {
  draft_id?: string;
  step?: string;
};

export type MatchResult = {
  recommended_participant: string;
  participant_id: string;
  match_score: number;
  main_reason: string;
  what_they_add: string;
  what_you_add_to_them: string;
  risks: string[];
  suggested_next_step: string;
};

export type TeamMatchResult = {
  members: Array<{ participant_id: string; discord_user_id?: string; name: string; capability: string }>;
  match_score: number;
  main_reason: string;
  capability_coverage: string;
  evidence_summary: string;
  risks: string[];
  suggested_next_step: string;
};

export type MatchingRound = {
  roundId: string;
  eventId: string;
  status: "published";
  createdByDiscordUserId: string;
  participantCount: number;
  createdAt: number;
  publishedAt: number;
};

export type OrganizerSession = {
  sessionId: string;
  organizerDiscordUserId: string;
  organizerUsername: string;
  manageableGuilds: Array<{ id: string; name: string }>;
  expiresAt: number;
};
