import {
  bindEventMatchingChannel,
  countParticipants,
  createMatchingRound,
  deleteDraft,
  getDraft,
  getEventByGuild,
  getLatestMatchingRound,
  getLatestPublishedSuggestions,
  getParticipantByDiscordUser,
  listParticipants,
  saveDraft,
  saveMatchingRoundSuggestion,
  upsertParticipant
} from "../db/repository";
import {
  COMMUNICATION_OPTIONS,
  DECISION_OPTIONS,
  SPEED_OPTIONS,
  TIMEZONE_OPTIONS,
  WORKING_HOURS_OPTIONS,
  invalidProofLinks,
  normalizeChannelName,
  normalizeChoice,
  parseBuildExamples,
  parseList,
  parseProofLinks,
  profileSummary,
  teamsSummary
} from "../matching/format";
import { topTeamSuggestions } from "../matching/scorer";
import type { Env, EventRecord, Participant, SignupDraft } from "../types";
import {
  InteractionResponseType,
  choicesMessage,
  ephemeralMessage,
  goalMessage,
  onlineLogisticsMessage,
  reviewMessage,
  signupDetailsModal,
  signupProfileModal
} from "./components";

type DiscordInteraction = {
  type: number;
  guild_id?: string;
  channel_id?: string;
  channel?: { id?: string; name?: string };
  member?: { user?: { id: string; username?: string } };
  user?: { id: string; username?: string };
  data?: {
    name?: string;
    custom_id?: string;
    values?: string[];
    options?: Array<{ name: string; type: number; value?: string; options?: Array<{ name: string; type: number; value?: string }> }>;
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

function subcommandName(interaction: DiscordInteraction): string {
  return interaction.data?.options?.[0]?.name || "status";
}

async function eventForInteraction(env: Env, interaction: DiscordInteraction): Promise<EventRecord | null> {
  return interaction.guild_id ? getEventByGuild(env.DB, interaction.guild_id) : null;
}

function channelReference(event: EventRecord): string {
  return event.matchingChannelId ? `<#${event.matchingChannelId}>` : `#${event.matchingChannelName}`;
}

async function ensureMatchmakingChannel(env: Env, event: EventRecord, interaction: DiscordInteraction) {
  if (event.matchingChannelId) {
    if (interaction.channel_id && interaction.channel_id === event.matchingChannelId) return null;
    if (!interaction.channel_id) return null;
    return ephemeralMessage(`Use Shipmates in ${channelReference(event)} for this event.`);
  }

  const currentChannelId = interaction.channel_id || interaction.channel?.id || "";
  const currentChannelName = normalizeChannelName(interaction.channel?.name || "");
  if (!currentChannelId && !interaction.channel?.name) return null;
  if (currentChannelId && currentChannelName === event.matchingChannelName) {
    await bindEventMatchingChannel(env.DB, event.eventId, currentChannelId);
    event.matchingChannelId = currentChannelId;
    return null;
  }

  if (!interaction.channel?.name) {
    return ephemeralMessage(
      `Use Shipmates in #${event.matchingChannelName}. If this is already that channel, paste its Discord channel ID into the organizer dashboard.`
    );
  }
  return ephemeralMessage(`Use Shipmates in #${event.matchingChannelName}. This keeps participant profiles and matching rounds in one place.`);
}

function needsOnlineLogistics(event: EventRecord): boolean {
  return event.eventFormat === "online" || event.eventFormat === "hybrid";
}

function normalizeExactChoice(value: string | undefined, allowed: string[], fallback: string): string {
  return allowed.includes(value || "") ? String(value) : fallback;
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
    previous_builds: draft.previous_builds || [],
    domain_expertise: draft.domain_expertise || "",
    goal_for_event: draft.goal_for_event || "learn",
    intensity_level: draft.intensity_level || "moderate",
    ai_workflow: draft.ai_workflow || "ai_native_prototyper",
    preferred_work_style: draft.preferred_work_style || {
      speed_vs_quality: "balanced",
      decision_style: "consensus",
      communication_style: "not_collected"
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
    desired_role: draft.desired_role || "ai_product_builder",
    roles_to_avoid: draft.roles_to_avoid || [],
    teammates_wanted: draft.teammates_wanted && draft.teammates_wanted.length > 0 ? draft.teammates_wanted : ["systems_api_integrator"],
    track_interests: draft.track_interests && draft.track_interests.length > 0 ? draft.track_interests : tracks.slice(0, 1)
  };
}

function applyGoalDefaults(draft: SignupDraft): SignupDraft {
  return {
    ...draft,
    goal_for_event: draft.goal_for_event || "win",
    intensity_level: draft.intensity_level || "intense",
    ai_workflow: draft.ai_workflow || "ai_native_prototyper",
    preferred_work_style: {
      speed_vs_quality: draft.preferred_work_style?.speed_vs_quality || "balanced",
      decision_style: draft.preferred_work_style?.decision_style || "consensus",
      communication_style: draft.preferred_work_style?.communication_style || "not_collected"
    }
  };
}

function applyOnlineDefaults(draft: SignupDraft): SignupDraft {
  return {
    ...draft,
    preferred_work_style: {
      speed_vs_quality: draft.preferred_work_style?.speed_vs_quality || "balanced",
      decision_style: draft.preferred_work_style?.decision_style || "consensus",
      communication_style: draft.preferred_work_style?.communication_style || "frequent_sync"
    },
    availability: {
      full_event: draft.availability?.full_event || false,
      hours_available: draft.availability?.hours_available || 0,
      timezone: draft.availability?.timezone || "UTC",
      working_hours: draft.availability?.working_hours || "flexible"
    }
  };
}

async function handleSignupCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this Discord server yet.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  if (!event.signupOpen) return ephemeralMessage(`Signup is closed for **${event.eventName}**.`);
  const userId = actorId(interaction);
  const activeDraft = await getDraft(env.DB, event.eventId, userId);
  const existing = activeDraft || (await getParticipantByDiscordUser(env.DB, event.eventId, userId));
  if (!activeDraft && existing) await saveDraft(env.DB, event.eventId, userId, existing);
  return signupProfileModal(existing || undefined);
}

async function handleProfileCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const participant = await getParticipantByDiscordUser(env.DB, event.eventId, actorId(interaction));
  if (!participant) return ephemeralMessage("No profile found. Run `/signup` first.");
  return ephemeralMessage(profileSummary(participant));
}

async function handleMatchesCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const userId = actorId(interaction);
  const participant = await getParticipantByDiscordUser(env.DB, event.eventId, userId);
  if (!participant) return ephemeralMessage("No profile found. Run `/signup` first.");
  const published = await getLatestPublishedSuggestions(env.DB, event.eventId, userId);
  if (!published) {
    return ephemeralMessage("No published matching round yet. Ask an organizer to run `/matching_round publish` after enough people have signed up.");
  }
  const roundDate = new Date(published.round.publishedAt * 1000).toISOString();
  return ephemeralMessage(`Latest matching round: \`${roundDate}\`\n\n${teamsSummary(participant.name, published.suggestions)}`);
}

async function handleEventStatusCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const status = event.signupOpen ? "open" : "closed";
  const total = await countParticipants(env.DB, event.eventId);
  return ephemeralMessage(
    `**${event.eventName}**\nFormat: \`${event.eventFormat}\`\nSignup: \`${status}\`\nParticipants: \`${total}\`\nMatchmaking channel: ${channelReference(event)}`
  );
}

async function handleMatchingRoundCommand(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const action = subcommandName(interaction);
  const participants = await listParticipants(env.DB, event.eventId);

  if (action === "preview") {
    const readyCount = participants.length;
    const eligibleCount = participants.filter((participant) => topTeamSuggestions(participant, participants, 3).length > 0).length;
    return ephemeralMessage(
      `Matching round preview for **${event.eventName}**:\nParticipants: \`${readyCount}\`\nParticipants with team suggestions: \`${eligibleCount}\`\nSuggested team size: \`3-5 people\`\nPublish with \`/matching_round publish\` when you are ready.`
    );
  }

  if (action === "publish") {
    if (participants.length < 3) {
      return ephemeralMessage("Need at least 3 confirmed participant profiles before publishing a matching round.");
    }
    const round = await createMatchingRound(env.DB, event.eventId, actorId(interaction), participants.length);
    let suggestionsSaved = 0;
    for (const participant of participants) {
      const suggestions = topTeamSuggestions(participant, participants, 3);
      await saveMatchingRoundSuggestion(env.DB, round.roundId, event.eventId, participant, suggestions);
      if (suggestions.length > 0) suggestionsSaved += 1;
    }
    return ephemeralMessage(
      `Published matching round for **${event.eventName}**.\nRound: \`${round.roundId}\`\nProfiles snapshotted: \`${participants.length}\`\nParticipants with suggestions: \`${suggestionsSaved}\`\nParticipants can now run \`/matches\`.`
    );
  }

  const latest = await getLatestMatchingRound(env.DB, event.eventId);
  if (!latest) {
    return ephemeralMessage(`No matching round has been published for **${event.eventName}** yet. Run \`/matching_round preview\` first.`);
  }
  const publishedAt = new Date(latest.publishedAt * 1000).toISOString();
  return ephemeralMessage(
    `Latest matching round for **${event.eventName}**:\nRound: \`${latest.roundId}\`\nPublished: \`${publishedAt}\`\nProfiles snapshotted: \`${latest.participantCount}\``
  );
}

async function handleProfileModal(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const userId = actorId(interaction);
  const values = modalValues(interaction);
  const existing = (await getDraft(env.DB, event.eventId, userId)) || {};
  const badLinks = invalidProofLinks(values.proof_links);
  if (badLinks.length > 0) {
    return ephemeralMessage("Work example links must be valid http or https URLs. Run `/signup` to update your draft.");
  }
  const draft = applyChoiceDefaults(event, {
    ...existing,
    name: values.name?.trim(),
    previous_builds: parseBuildExamples(values.previous_builds),
    strongest_skills: parseBuildExamples(values.previous_builds),
    can_ship: parseList(values.can_ship),
    domain_expertise: values.domain_expertise?.trim() || "",
    proof_links: parseProofLinks(values.proof_links)
  });
  await saveDraft(env.DB, event.eventId, userId, draft);
  return choicesMessage(event, draft);
}

async function handleDetailsModal(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const userId = actorId(interaction);
  const values = modalValues(interaction);
  const existing = (await getDraft(env.DB, event.eventId, userId)) || {};
  const hours = Number.parseInt(values.hours_available || "0", 10);
  if (!Number.isFinite(hours) || hours < 1 || hours > 96) {
    return ephemeralMessage("Hours available must be a number between 1 and 96. Run `/signup` to update your draft.");
  }
  const draft: SignupDraft = {
    ...existing,
    availability: {
      full_event: hours >= 20,
      hours_available: hours,
      timezone: existing.availability?.timezone,
      working_hours: existing.availability?.working_hours
    },
    preferred_work_style: {
      speed_vs_quality: normalizeChoice(existing.preferred_work_style?.speed_vs_quality, SPEED_OPTIONS, "balanced"),
      decision_style: normalizeChoice(existing.preferred_work_style?.decision_style, DECISION_OPTIONS, "consensus"),
      communication_style: needsOnlineLogistics(event)
        ? normalizeChoice(existing.preferred_work_style?.communication_style, COMMUNICATION_OPTIONS, "frequent_sync")
        : "not_collected"
    }
  };
  await saveDraft(env.DB, event.eventId, userId, draft);
  const profile = participantFromDraft(draft, event.eventId, userId);
  return reviewMessage(`Review your profile for **${event.eventName}**:\n\n${profileSummary(profile)}`);
}

async function handleComponent(env: Env, interaction: DiscordInteraction) {
  const event = await eventForInteraction(env, interaction);
  if (!event) return ephemeralMessage("No Shipmates event is configured for this server.");
  const channelGuard = await ensureMatchmakingChannel(env, event, interaction);
  if (channelGuard) return channelGuard;
  const userId = actorId(interaction);
  const customId = interaction.data?.custom_id || "";
  const draft = (await getDraft(env.DB, event.eventId, userId)) || {};

  if (customId.startsWith("signup_select:")) {
    const field = customId.replace("signup_select:", "");
    const values = interaction.data?.values || [];
    if (["desired_role", "goal_for_event", "intensity_level"].includes(field)) {
      (draft as Record<string, unknown>)[field] = values[0];
    } else if (field === "ai_workflow") {
      draft.ai_workflow = values[0];
    } else if (["speed_vs_quality", "decision_style", "communication_style"].includes(field)) {
      const currentWorkStyle = {
        speed_vs_quality: draft.preferred_work_style?.speed_vs_quality || "balanced",
        decision_style: draft.preferred_work_style?.decision_style || "consensus",
        communication_style: draft.preferred_work_style?.communication_style || (needsOnlineLogistics(event) ? "frequent_sync" : "not_collected")
      };
      const selected = values[0];
      if (field === "speed_vs_quality") currentWorkStyle.speed_vs_quality = normalizeChoice(selected, SPEED_OPTIONS, "balanced");
      if (field === "decision_style") currentWorkStyle.decision_style = normalizeChoice(selected, DECISION_OPTIONS, "consensus");
      if (field === "communication_style") currentWorkStyle.communication_style = normalizeChoice(selected, COMMUNICATION_OPTIONS, "frequent_sync");
      draft.preferred_work_style = currentWorkStyle;
    } else if (["timezone", "working_hours"].includes(field)) {
      draft.preferred_work_style = {
        speed_vs_quality: draft.preferred_work_style?.speed_vs_quality || "balanced",
        decision_style: draft.preferred_work_style?.decision_style || "consensus",
        communication_style: draft.preferred_work_style?.communication_style || (needsOnlineLogistics(event) ? "frequent_sync" : "not_collected")
      };
      const currentAvailability = {
        full_event: draft.availability?.full_event || false,
        hours_available: draft.availability?.hours_available || 0,
        timezone: draft.availability?.timezone || "UTC",
        working_hours: draft.availability?.working_hours || "flexible"
      };
      if (field === "timezone") currentAvailability.timezone = normalizeExactChoice(values[0], TIMEZONE_OPTIONS, "UTC");
      if (field === "working_hours") currentAvailability.working_hours = normalizeChoice(values[0], WORKING_HOURS_OPTIONS, "flexible");
      draft.availability = currentAvailability;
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
    if (needsOnlineLogistics(event)) return onlineLogisticsMessage(applyOnlineDefaults(goalDraft));
    return signupDetailsModal(goalDraft);
  }
  if (customId === "signup_to_details_modal") {
    const onlineDraft = applyOnlineDefaults(draft);
    await saveDraft(env.DB, event.eventId, userId, onlineDraft);
    return signupDetailsModal(onlineDraft);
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
    if (name === "matching_round") return handleMatchingRoundCommand(env, interaction);
  }
  if (interaction.type === 3) return handleComponent(env, interaction);
  if (interaction.type === 5) {
    if (interaction.data?.custom_id === "signup_profile") return handleProfileModal(env, interaction);
    if (interaction.data?.custom_id === "signup_details") return handleDetailsModal(env, interaction);
  }
  return ephemeralMessage("Unsupported interaction.");
}
