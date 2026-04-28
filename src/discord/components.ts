import type { EventRecord, Participant, SignupDraft } from "../types";
import { GOAL_OPTIONS, INTENSITY_OPTIONS, ROLE_OPTIONS } from "../matching/format";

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

function select(customId: string, placeholder: string, values: string[], selected: string[] = [], minValues = 1, maxValues = 1) {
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
          label: label(value),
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
        textInput("strongest_skills", "Strongest skills", {
          value: existing?.strongest_skills?.join(", "),
          placeholder: "python, fastapi, sql",
          paragraph: true
        }),
        textInput("can_ship", "What can you ship this weekend?", {
          value: existing?.can_ship?.join(", "),
          placeholder: "api integration, demo UI, pitch deck",
          paragraph: true
        }),
        textInput("bad_fit_team_description", "Bad-fit team description", {
          value: existing?.bad_fit_team_description,
          placeholder: "no builders, unclear owner, too many presenters",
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
      content: "Choose the profile details that drive matching, then continue.",
      components: [
        select("signup_select:desired_role", "Desired role", ROLE_OPTIONS, [draft.desired_role || "backend"]),
        select("signup_select:roles_to_avoid", "Roles to avoid", ROLE_OPTIONS, draft.roles_to_avoid || [], 0, 5),
        select("signup_select:teammates_wanted", "Teammates wanted", ROLE_OPTIONS, draft.teammates_wanted || [], 1, 5),
        select("signup_select:track_interests", "Track interests", tracks, draft.track_interests || tracks.slice(0, 1), 1, 5),
        { type: 1, components: [button("signup_to_goal", "Continue", 1)] }
      ]
    }
  };
}

export function goalMessage(draft: SignupDraft) {
  return {
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: {
      content: "Choose your event goal and working intensity.",
      components: [
        select("signup_select:goal_for_event", "Goal for event", GOAL_OPTIONS, [draft.goal_for_event || "win"]),
        select("signup_select:intensity_level", "Intensity", INTENSITY_OPTIONS, [draft.intensity_level || "intense"]),
        { type: 1, components: [button("signup_to_details", "Continue", 1)] }
      ]
    }
  };
}

export function signupDetailsModal(draft: SignupDraft) {
  return {
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: "signup_details",
      title: "Availability and proof",
      components: [
        textInput("hours_available", "Hours available", {
          value: draft.availability?.hours_available ? String(draft.availability.hours_available) : "",
          placeholder: "24"
        }),
        textInput("speed_vs_quality", "Speed style", {
          value: draft.preferred_work_style?.speed_vs_quality || "balanced",
          placeholder: "fast_prototype, balanced, or careful"
        }),
        textInput("decision_style", "Decision style", {
          value: draft.preferred_work_style?.decision_style || "consensus",
          placeholder: "leader, consensus, or independent"
        }),
        textInput("communication_style", "Communication style", {
          value: draft.preferred_work_style?.communication_style || "frequent_sync",
          placeholder: "frequent_sync, async, or minimal"
        }),
        textInput("proof_links", "Proof links", {
          value: draft.proof_links?.map((link) => link.url).join(", "),
          placeholder: "GitHub, portfolio, demo, LinkedIn",
          required: false,
          paragraph: true
        })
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
      content
    }
  };
}
