import type { EventRecord, Participant, SignupDraft } from "../types";
import {
  COMMUNICATION_OPTIONS,
  GOAL_OPTIONS,
  INTENSITY_OPTIONS,
  AI_WORKFLOW_OPTIONS,
  CAPABILITY_OPTIONS,
  SPEED_OPTIONS,
  TIMEZONE_OPTIONS,
  WORKING_HOURS_OPTIONS
} from "../matching/format";

export const InteractionResponseType = {
  PONG: 1,
  CHANNEL_MESSAGE_WITH_SOURCE: 4,
  DEFERRED_UPDATE_MESSAGE: 6,
  UPDATE_MESSAGE: 7,
  MODAL: 9
} as const;

export const MessageFlags = {
  EPHEMERAL: 64
} as const;

type SelectOption = {
  label: string;
  value: string;
  default?: boolean;
};

function label(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function optionLabel(value: string, prefix?: string): string {
  const text = prefix ? `${prefix}: ${label(value)}` : label(value);
  return text.length <= 100 ? text : `${text.slice(0, 97)}...`;
}

function textInput(customId: string, labelText: string, options: { value?: string; placeholder?: string; required?: boolean; paragraph?: boolean } = {}) {
  return {
    type: 1,
    components: [
      {
        type: 4,
        custom_id: customId,
        label: labelText,
        style: options.paragraph ? 2 : 1,
        required: options.required ?? true,
        value: options.value ?? undefined,
        placeholder: options.placeholder,
        max_length: options.paragraph ? 400 : 100
      }
    ]
  };
}

function select(
  customId: string,
  placeholder: string,
  values: string[],
  selected: string[] = [],
  minValues = 1,
  maxValues = 1,
  labelPrefix?: string
) {
  const selectedSet = new Set(selected);
  return {
    type: 1,
    components: [
      {
        type: 3,
        custom_id: customId,
        placeholder,
        min_values: minValues,
        max_values: Math.max(minValues, Math.min(maxValues, values.length, 25)),
        options: values.slice(0, 25).map<SelectOption>((value) => ({
          label: optionLabel(value, labelPrefix),
          value,
          default: selectedSet.has(value) || undefined
        }))
      }
    ]
  };
}

function button(customId: string, labelText: string, style: number) {
  return {
    type: 2,
    custom_id: customId,
    label: labelText,
    style
  };
}

export function signupProfileModal(existing?: Partial<Participant>) {
  return {
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: "signup_profile",
      title: "Hackathon profile",
      components: [
        textInput("name", "Name", { value: existing?.name, placeholder: "Avery" }),
        textInput("previous_builds", "Past builds / examples", {
          value: existing?.previous_builds?.join("\n"),
          placeholder: "Shipped an AI study planner; built a Discord bot; launched a climate data demo",
          paragraph: true
        }),
        textInput("can_ship", "What can you build during this event?", {
          value: existing?.can_ship?.join(", "),
          placeholder: "api integration, demo UI, pitch deck",
          paragraph: true
        }),
        textInput("domain_expertise", "Domain expertise", {
          value: existing?.domain_expertise,
          placeholder: "fintech, climate, biotech, education, gaming",
          required: false,
          paragraph: false
        }),
        textInput("proof_links", "Work examples / links", {
          value: existing?.proof_links?.map((link) => link.url).join(", "),
          placeholder: "Optional: GitHub, portfolio, demo, past project",
          required: false,
          paragraph: true
        })
      ]
    }
  };
}

export function choicesMessage(event: EventRecord, draft: SignupDraft) {
  const tracks = event.tracks.length > 0 ? event.tracks : ["voice_ai", "developer_tools", "healthcare", "education", "ai"];
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: MessageFlags.EPHEMERAL,
      content:
        "Choose the profile details that drive matching, then continue.\n" +
        "1. Primary capability\n" +
        "2. Capabilities you want to avoid\n" +
        "3. Capabilities you want on your team\n" +
        "4. Track interests",
      components: [
        select("signup_select:desired_role", "Primary capability", CAPABILITY_OPTIONS, [draft.desired_role || "ai_product_builder"], 1, 1, "Primary"),
        select("signup_select:roles_to_avoid", "Capabilities to avoid", CAPABILITY_OPTIONS, draft.roles_to_avoid || [], 0, 5, "Avoid"),
        select(
          "signup_select:teammates_wanted",
          "Capabilities wanted on team",
          CAPABILITY_OPTIONS,
          draft.teammates_wanted || [],
          1,
          5,
          "Wanted teammate"
        ),
        select("signup_select:track_interests", "Track interests", tracks, draft.track_interests || tracks.slice(0, 1), 1, 5, "Track"),
        { type: 1, components: [button("signup_to_goal", "Continue", 1)] }
      ]
    }
  };
}

export function goalMessage(draft: SignupDraft) {
  return {
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: {
      content:
        "Choose your event goal, intensity, and AI workflow.\n" +
        "1. Goal for this event\n" +
        "2. Intensity level\n" +
        "3. AI workflow style\n" +
        "4. Speed versus quality preference",
      components: [
        select("signup_select:goal_for_event", "Goal for event", GOAL_OPTIONS, [draft.goal_for_event || "win"], 1, 1, "Goal"),
        select("signup_select:intensity_level", "Intensity", INTENSITY_OPTIONS, [draft.intensity_level || "intense"], 1, 1, "Intensity"),
        select("signup_select:ai_workflow", "AI workflow", AI_WORKFLOW_OPTIONS, [draft.ai_workflow || "ai_native_prototyper"], 1, 1, "AI workflow"),
        select(
          "signup_select:speed_vs_quality",
          "Speed style",
          SPEED_OPTIONS,
          [draft.preferred_work_style?.speed_vs_quality || "balanced"],
          1,
          1,
          "Speed/quality"
        ),
        { type: 1, components: [button("signup_to_details", "Continue", 1)] }
      ]
    }
  };
}

export function onlineLogisticsMessage(draft: SignupDraft) {
  return {
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: {
      content:
        "Choose online collaboration details. These are only used for online or hybrid events.\n" +
        "1. Communication preference\n" +
        "2. Timezone\n" +
        "3. Working hours",
      components: [
        select(
          "signup_select:communication_style",
          "Communication",
          COMMUNICATION_OPTIONS,
          [draft.preferred_work_style?.communication_style || "frequent_sync"],
          1,
          1,
          "Communication"
        ),
        select("signup_select:timezone", "Timezone", TIMEZONE_OPTIONS, [draft.availability?.timezone || "UTC"], 1, 1, "Timezone"),
        select("signup_select:working_hours", "Working hours", WORKING_HOURS_OPTIONS, [draft.availability?.working_hours || "flexible"], 1, 1, "Working hours"),
        { type: 1, components: [button("signup_to_review", "Review profile", 1)] }
      ]
    }
  };
}

export function reviewMessage(content: string) {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: MessageFlags.EPHEMERAL,
      content,
      components: [
        {
          type: 1,
          components: [
            button("signup_confirm", "Confirm", 3),
            button("signup_edit", "Edit", 2),
            button("signup_cancel", "Cancel", 4)
          ]
        }
      ]
    }
  };
}

export function ephemeralMessage(content: string) {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: MessageFlags.EPHEMERAL,
      allowed_mentions: { parse: [] },
      content
    }
  };
}
