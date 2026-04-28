import {
  candidateParticipants,
  countParticipants,
  deleteDraft,
  getDraft,
  getEventByGuild,
  getParticipantByDiscordUser,
  saveDraft,
  upsertParticipant
} from "../db/repository";
import {
  COMMUNICATION_OPTIONS,
  DECISION_OPTIONS,
  SPEED_OPTIONS,
  matchesSummary,
  normalizeChoice,
  parseList,
  parseProofLinks,
  profileSummary
} from "../matching/format";
import { topMatches } from "../matching/scorer";
import type { Env, EventRecord, Participant, SignupDraft } from "../types";
import {
  InteractionResponseType,
  choicesMessage,
  ephemeralMessage,
  goalMessage,
  reviewMessage,
  signupDetailsModal,
  signupProfileModal
} from "./components";

type DiscordInteraction = {
  type: number;
  guild_id?: string;
  member?: { user?: { id: string; username?: string } };
  user?: { id: string; username?: string };
  data?: {
    name?: string;
    custom_id?: string;
    values?: string[];
    components?: Array<{ components?: Array<{ custom_id: string; value?: string }> }>;
  };
};

function actorId(interaction: DiscordInteraction): string {
  return interaction.member?.user?.id || interaction.user?.id || "";
}

function modalValues(interaction: DiscordInteraction): Record<string, string> {
  const values: Record<string, string> = {};
  for (const row of interaction.data?.components || []) {
    for (const component of row.components || []) {
      values[component.custom_id] = component.value || "";
    }
  }
  return values;
}

async function eventForInteraction(env: Env, interaction: DiscordInteraction): Promise<EventRecord | null> {
  return interaction.guild_id ? getEventByGuild(env.DB, interaction.guild_id) : null;
}

function participantFromDraft(draft: SignupDraft, eventId: string, discordUserId: string): Participant {
  return {
    participant_id: draft.participant_id || crypto.randomUUID(),
    event_id: eventId,
    discord_user_id: discordUserId,
    name: draft.name || "Unnamed",
    team_status: draft.team_status || "looking",
    track_interests: draft.track_interests || [],
    desired_role: draft.desired_role || "other",
    roles_to_avoid: draft.roles_to_avoid || [],
    strongest_skills: draft.strongest_skills || [],
    can_ship: draft.can_ship || [],
    goal_for_event: draft.goal_for_event || "learn",
    intensity_level: draft.intensity_level || "moderate",
    preferred_work_style: draft.preferred_work_style || {
      speed_vs_quality: "balanced",
      decision_style: "consensus",
      communication_style: "frequent_sync"
    },
    availability: draft.availability || { full_event: false, hours_available: 0 },
    teammates_wanted: draft.teammates_wanted || [],
    bad_fit_team_description: draft.bad_fit_team_description || "",
    proof_links: draft.proof_links || [],
    profile_confidence: draft.profile_confidence || "medium"
  };
}

function applyChoiceDefaults(event: EventRecord, draft: SignupDraft): SignupDraft {
  const tracks = event.tracks.length > 0 ? event.tracks : ["voice_ai", "developer_tools", "healthcare", "education", "ai"];
  return {
    ...draft,
    desired_role: draft.desired_role || "backend",
    roles_to_avoid: draft.roles_to_avoid || [],
    teammates_wanted: draft.teammates_wanted && draft.teammates_wanted.length > 0 ? draft.teammates_wanted : ["frontend"],
    track_interests: draft.track_interests && draft.track_interests.length > 0 ? draft.track_interests : tracks.slice(0, 1)
  };
}

function applyGoalDefaults(draft: SignupDraft): SignupDraft {
  return {
    ...draft,
    goal_for_event: draft.goal_for_event || "win",
    intensity_level: draft.intensity_level || "intense"
  };
}

async function handleSignupCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this Discord server yet.");
  if (!event.signupOpen) return ephemeralMessage(`Signup is closed for **${event.eventName}**.`);
  const existing = await getParticipantByDiscordUser(env.DB, event.eventId, actorId(interaction));
  return signupProfileModal(existing || undefined);
}

async function handleProfileCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const participant = await getParticipantByDiscordUser(env.DB, event.eventId, actorId(interaction));
  if (!participant) return ephemeralMessage("No profile found. Run `/signup` first.");
  return ephemeralMessage(profileSummary(participant));
}

async function handleMatchesCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const participant = await getParticipantByDiscordUser(env.DB, event.eventId, actorId(interaction));
  if (!participant) return ephemeralMessage("No profile found. Run `/signup` first.");
  const candidates = await candidateParticipants(env.DB, event.eventId, participant);
  const ranked = topMatches(participant, candidates, 5);
  return ephemeralMessage(matchesSummary(participant.name, ranked));
}

async function handleEventStatusCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const status = event.signupOpen ? "open" : "closed";
  const total = await countParticipants(env.DB, event.eventId);
  return ephemeralMessage(
    `**${event.eventName}**\nSignup: \`${status}\`\nParticipants: \`${total}\`\nMatching channel: \`${event.matchingChannelId || "not set"}\``
  );
}

async function handleProfileModal(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const userId = actorId(interaction);
  const values = modalValues(interaction);
  const existing = (await getDraft(env.DB, event.eventId, userId)) || {};
  const draft = applyChoiceDefaults(event, {
    ...existing,
    name: values.name?.trim(),
    strongest_skills: parseList(values.strongest_skills),
    can_ship: parseList(values.can_ship),
    bad_fit_team_description: values.bad_fit_team_description?.trim() || ""
  });
  await saveDraft(env.DB, event.eventId, userId, draft);
  return choicesMessage(event, draft);
}

async function handleDetailsModal(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const userId = actorId(interaction);
  const values = modalValues(interaction);
  const existing = (await getDraft(env.DB, event.eventId, userId)) || {};
  const hours = Number.parseInt(values.hours_available || "0", 10);
  const draft: SignupDraft = {
    ...existing,
    availability: { full_event: Number.isFinite(hours) && hours >= 20, hours_available: Number.isFinite(hours) ? Math.max(0, hours) : 0 },
    preferred_work_style: {
      speed_vs_quality: normalizeChoice(values.speed_vs_quality, SPEED_OPTIONS, "balanced"),
      decision_style: normalizeChoice(values.decision_style, DECISION_OPTIONS, "consensus"),
      communication_style: normalizeChoice(values.communication_style, COMMUNICATION_OPTIONS, "frequent_sync")
    },
    proof_links: parseProofLinks(values.proof_links)
  };
  await saveDraft(env.DB, event.eventId, userId, draft);
  const profile = participantFromDraft(draft, event.eventId, userId);
  return reviewMessage(`Review your profile for **${event.eventName}**:\n\n${profileSummary(profile)}`);
}

async function handleComponent(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const userId = actorId(interaction);
  const customId = interaction.data?.custom_id || "";
  const draft = (await getDraft(env.DB, event.eventId, userId)) || {};

  if (customId.startsWith("signup_select:")) {
    const field = customId.replace("signup_select:", "");
    const values = interaction.data?.values || [];
    if (["desired_role", "goal_for_event", "intensity_level"].includes(field)) {
      (draft as Record<string, unknown>)[field] = values[0];
    } else {
      (draft as Record<string, unknown>)[field] = values;
    }
    await saveDraft(env.DB, event.eventId, userId, draft);
    return { type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE };
  }

  if (customId === "signup_to_goal") {
    const choiceDraft = applyChoiceDefaults(event, draft);
    await saveDraft(env.DB, event.eventId, userId, choiceDraft);
    return goalMessage(choiceDraft);
  }
  if (customId === "signup_to_details") {
    const goalDraft = applyGoalDefaults(draft);
    await saveDraft(env.DB, event.eventId, userId, goalDraft);
    return signupDetailsModal(goalDraft);
  }
  if (customId === "signup_edit") return signupProfileModal(draft);
  if (customId === "signup_cancel") {
    await deleteDraft(env.DB, event.eventId, userId);
    return {
      type: InteractionResponseType.UPDATE_MESSAGE,
      data: { content: "Signup cancelled. Run `/signup` to start again.", components: [] }
    };
  }
  if (customId === "signup_confirm") {
    const profile = participantFromDraft(draft, event.eventId, userId);
    await upsertParticipant(env.DB, profile);
    await deleteDraft(env.DB, event.eventId, userId);
    return {
      type: InteractionResponseType.UPDATE_MESSAGE,
      data: { content: `Saved your profile for **${event.eventName}**. Run \`/matches\` when you are ready.`, components: [] }
    };
  }

  return ephemeralMessage("Unknown signup action.");
}

export async function handleDiscordInteraction(env: Env, interaction: DiscordInteraction) {
  if (interaction.type === 1) return { type: InteractionResponseType.PONG };
  if (interaction.type === 2) {
    const name = interaction.data?.name;
    if (name === "signup") return handleSignupCommand(env, interaction);
    if (name === "profile") return handleProfileCommand(env, interaction);
    if (name === "matches") return handleMatchesCommand(env, interaction);
    if (name === "event_status") return handleEventStatusCommand(env, interaction);
  }
  if (interaction.type === 3) return handleComponent(env, interaction);
  if (interaction.type === 5) {
    if (interaction.data?.custom_id === "signup_profile") return handleProfileModal(env, interaction);
    if (interaction.data?.custom_id === "signup_details") return handleDetailsModal(env, interaction);
  }
  return ephemeralMessage("Unsupported interaction.");
}
