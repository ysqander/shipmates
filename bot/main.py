from __future__ import annotations

import json
import os
import uuid
from typing import Any

import discord
from discord import app_commands
from discord.ext import commands

from bot.db import (
    DEFAULT_EVENT_ID,
    count_participants,
    fetch_all,
    fetch_by_discord_user,
    fetch_event,
    fetch_event_by_guild,
    init_db,
    upsert_participant,
)
from bot.engine import top_matches
from bot.signup import (
    COMMUNICATION_OPTIONS,
    DECISION_OPTIONS,
    GOAL_OPTIONS,
    INTENSITY_OPTIONS,
    ROLE_OPTIONS,
    SPEED_OPTIONS,
    build_participant_payload,
    matches_summary,
    normalize_choice,
    parse_list,
    parse_proof_links,
    profile_summary,
)

DESCRIPTION = "Hackathon matchmaking MVP bot."

intents = discord.Intents.default()
intents.message_content = True
bot = commands.Bot(command_prefix="!", intents=intents, description=DESCRIPTION)

REQUIRED_FIELDS = [
    "name",
    "desired_role",
    "strongest_skills",
    "goal_for_event",
    "intensity_level",
    "availability",
    "teammates_wanted",
    "track_interests",
]


def _legacy_or_guild_event(guild: discord.Guild | None) -> dict[str, Any] | None:
    if guild:
        event = fetch_event_by_guild(str(guild.id))
        if event:
            return event
    return fetch_event(DEFAULT_EVENT_ID)


def _event_for_interaction(interaction: discord.Interaction) -> dict[str, Any] | None:
    if not interaction.guild:
        return None
    return fetch_event_by_guild(str(interaction.guild.id))


def _select_options(values: list[str], selected: list[str] | None = None) -> list[discord.SelectOption]:
    selected_set = set(selected or [])
    return [
        discord.SelectOption(label=value.replace("_", " ").title(), value=value, default=value in selected_set)
        for value in values[:25]
    ]


class DraftSelect(discord.ui.Select):
    def __init__(
        self,
        *,
        draft: dict[str, Any],
        key: str,
        placeholder: str,
        values: list[str],
        min_values: int = 1,
        max_values: int = 1,
    ) -> None:
        self.draft = draft
        self.key = key
        current = draft.get(key, [])
        selected = current if isinstance(current, list) else [current]
        super().__init__(
            placeholder=placeholder,
            min_values=min_values,
            max_values=max_values,
            options=_select_options(values, selected),
        )

    async def callback(self, interaction: discord.Interaction) -> None:
        self.draft[self.key] = self.values if self.max_values > 1 else self.values[0]
        await interaction.response.defer(ephemeral=True)


class SignupProfileModal(discord.ui.Modal):
    def __init__(self, event: dict[str, Any], draft: dict[str, Any] | None = None) -> None:
        super().__init__(title="Hackathon profile")
        self.event = event
        self.draft = draft or {}
        self.name_input = discord.ui.TextInput(
            label="Name",
            max_length=80,
            default=self.draft.get("name", ""),
            placeholder="Avery",
        )
        self.skills_input = discord.ui.TextInput(
            label="Strongest skills",
            style=discord.TextStyle.paragraph,
            max_length=300,
            default=", ".join(self.draft.get("strongest_skills", [])),
            placeholder="python, fastapi, sql",
        )
        self.ship_input = discord.ui.TextInput(
            label="What can you ship this weekend?",
            style=discord.TextStyle.paragraph,
            max_length=300,
            default=", ".join(self.draft.get("can_ship", [])),
            placeholder="api integration, demo UI, pitch deck",
        )
        self.bad_fit_input = discord.ui.TextInput(
            label="Bad-fit team description",
            style=discord.TextStyle.paragraph,
            required=False,
            max_length=300,
            default=self.draft.get("bad_fit_team_description", ""),
            placeholder="no builders, unclear owner, too many presenters",
        )
        for item in (self.name_input, self.skills_input, self.ship_input, self.bad_fit_input):
            self.add_item(item)

    async def on_submit(self, interaction: discord.Interaction) -> None:
        self.draft.update(
            {
                "name": str(self.name_input.value).strip(),
                "strongest_skills": parse_list(str(self.skills_input.value)),
                "can_ship": parse_list(str(self.ship_input.value)),
                "bad_fit_team_description": str(self.bad_fit_input.value).strip(),
            }
        )
        view = SignupChoicesView(self.event, self.draft)
        await interaction.response.send_message(
            "Choose the profile details that drive matching, then continue.",
            view=view,
            ephemeral=True,
        )


class SignupChoicesView(discord.ui.View):
    def __init__(self, event: dict[str, Any], draft: dict[str, Any]) -> None:
        super().__init__(timeout=900)
        self.event = event
        self.draft = draft
        tracks = event.get("tracks") or ["voice_ai", "developer_tools", "healthcare", "education", "ai"]
        self.draft.setdefault("desired_role", "backend")
        self.draft.setdefault("roles_to_avoid", [])
        self.draft.setdefault("teammates_wanted", [])
        self.draft.setdefault("track_interests", tracks[:1])
        self.add_item(DraftSelect(draft=draft, key="desired_role", placeholder="Desired role", values=ROLE_OPTIONS))
        self.add_item(
            DraftSelect(
                draft=draft,
                key="roles_to_avoid",
                placeholder="Roles to avoid",
                values=ROLE_OPTIONS,
                min_values=0,
                max_values=min(5, len(ROLE_OPTIONS)),
            )
        )
        self.add_item(
            DraftSelect(
                draft=draft,
                key="teammates_wanted",
                placeholder="Teammates wanted",
                values=ROLE_OPTIONS,
                min_values=1,
                max_values=min(5, len(ROLE_OPTIONS)),
            )
        )
        self.add_item(
            DraftSelect(
                draft=draft,
                key="track_interests",
                placeholder="Track interests",
                values=tracks,
                min_values=1,
                max_values=min(5, len(tracks)),
            )
        )

    @discord.ui.button(label="Continue", style=discord.ButtonStyle.primary)
    async def continue_button(self, interaction: discord.Interaction, _: discord.ui.Button) -> None:
        await interaction.response.edit_message(
            content="Choose your event goal and working intensity.",
            view=SignupGoalView(self.event, self.draft),
        )


class SignupGoalView(discord.ui.View):
    def __init__(self, event: dict[str, Any], draft: dict[str, Any]) -> None:
        super().__init__(timeout=900)
        self.event = event
        self.draft = draft
        self.draft.setdefault("goal_for_event", "win")
        self.draft.setdefault("intensity_level", "intense")
        self.add_item(DraftSelect(draft=draft, key="goal_for_event", placeholder="Goal for event", values=GOAL_OPTIONS))
        self.add_item(
            DraftSelect(draft=draft, key="intensity_level", placeholder="Intensity", values=INTENSITY_OPTIONS)
        )

    @discord.ui.button(label="Continue", style=discord.ButtonStyle.primary)
    async def continue_button(self, interaction: discord.Interaction, _: discord.ui.Button) -> None:
        await interaction.response.send_modal(SignupDetailsModal(self.event, self.draft))


class SignupDetailsModal(discord.ui.Modal):
    def __init__(self, event: dict[str, Any], draft: dict[str, Any]) -> None:
        super().__init__(title="Availability and proof")
        self.event = event
        self.draft = draft
        work_style = draft.get("preferred_work_style") or {}
        availability = draft.get("availability") or {}
        self.hours_input = discord.ui.TextInput(
            label="Hours available",
            max_length=4,
            default=str(availability.get("hours_available", "")),
            placeholder="24",
        )
        self.speed_input = discord.ui.TextInput(
            label="Speed style",
            max_length=32,
            default=work_style.get("speed_vs_quality", "balanced"),
            placeholder="fast_prototype, balanced, or careful",
        )
        self.decision_input = discord.ui.TextInput(
            label="Decision style",
            max_length=32,
            default=work_style.get("decision_style", "consensus"),
            placeholder="leader, consensus, or independent",
        )
        self.communication_input = discord.ui.TextInput(
            label="Communication style",
            max_length=32,
            default=work_style.get("communication_style", "frequent_sync"),
            placeholder="frequent_sync, async, or minimal",
        )
        self.proof_input = discord.ui.TextInput(
            label="Proof links",
            style=discord.TextStyle.paragraph,
            required=False,
            max_length=400,
            default=", ".join(link.get("url", "") for link in draft.get("proof_links", [])),
            placeholder="GitHub, portfolio, demo, LinkedIn",
        )
        for item in (
            self.hours_input,
            self.speed_input,
            self.decision_input,
            self.communication_input,
            self.proof_input,
        ):
            self.add_item(item)

    async def on_submit(self, interaction: discord.Interaction) -> None:
        try:
            hours = int(str(self.hours_input.value).strip())
        except ValueError:
            hours = 0
        self.draft.update(
            {
                "availability": {"full_event": hours >= 20, "hours_available": max(0, hours)},
                "preferred_work_style": {
                    "speed_vs_quality": normalize_choice(str(self.speed_input.value), SPEED_OPTIONS, "balanced"),
                    "decision_style": normalize_choice(str(self.decision_input.value), DECISION_OPTIONS, "consensus"),
                    "communication_style": normalize_choice(
                        str(self.communication_input.value), COMMUNICATION_OPTIONS, "frequent_sync"
                    ),
                },
                "proof_links": parse_proof_links(str(self.proof_input.value)),
            }
        )
        profile = build_participant_payload(
            self.draft,
            event_id=self.event["event_id"],
            discord_user_id=str(interaction.user.id),
        )
        await interaction.response.send_message(
            f"Review your profile for **{self.event['event_name']}**:\n\n{profile_summary(profile)}",
            view=ConfirmSignupView(self.event, self.draft),
            ephemeral=True,
        )


class ConfirmSignupView(discord.ui.View):
    def __init__(self, event: dict[str, Any], draft: dict[str, Any]) -> None:
        super().__init__(timeout=900)
        self.event = event
        self.draft = draft

    @discord.ui.button(label="Confirm", style=discord.ButtonStyle.success)
    async def confirm_button(self, interaction: discord.Interaction, _: discord.ui.Button) -> None:
        profile = build_participant_payload(
            self.draft,
            event_id=self.event["event_id"],
            discord_user_id=str(interaction.user.id),
        )
        upsert_participant(profile)
        await interaction.response.edit_message(
            content=f"Saved your profile for **{self.event['event_name']}**. Run `/matches` when you are ready.",
            view=None,
        )

    @discord.ui.button(label="Edit", style=discord.ButtonStyle.secondary)
    async def edit_button(self, interaction: discord.Interaction, _: discord.ui.Button) -> None:
        await interaction.response.send_modal(SignupProfileModal(self.event, self.draft))

    @discord.ui.button(label="Cancel", style=discord.ButtonStyle.danger)
    async def cancel_button(self, interaction: discord.Interaction, _: discord.ui.Button) -> None:
        await interaction.response.edit_message(content="Signup cancelled. Run `/signup` to start again.", view=None)


@bot.event
async def on_ready() -> None:
    if not getattr(bot, "commands_synced", False):
        await bot.tree.sync()
        bot.commands_synced = True
    print(f"Logged in as {bot.user} (id={bot.user.id})")


@bot.tree.command(name="signup", description="Create or edit your hackathon matching profile.")
async def slash_signup(interaction: discord.Interaction) -> None:
    event = _event_for_interaction(interaction)
    if not event:
        await interaction.response.send_message(
            "No Shipmates event is configured for this Discord server yet.",
            ephemeral=True,
        )
        return
    if not event["signup_open"]:
        await interaction.response.send_message(
            f"Signup is closed for **{event['event_name']}**.",
            ephemeral=True,
        )
        return
    existing = fetch_by_discord_user(str(interaction.user.id), event["event_id"])
    draft = dict(existing) if existing else {}
    await interaction.response.send_modal(SignupProfileModal(event, draft))


@bot.tree.command(name="profile", description="Show your saved Shipmates profile.")
async def slash_profile(interaction: discord.Interaction) -> None:
    event = _event_for_interaction(interaction)
    if not event:
        await interaction.response.send_message("No Shipmates event is configured for this server.", ephemeral=True)
        return
    participant = fetch_by_discord_user(str(interaction.user.id), event["event_id"])
    if not participant:
        await interaction.response.send_message("No profile found. Run `/signup` first.", ephemeral=True)
        return
    await interaction.response.send_message(profile_summary(participant), ephemeral=True)


@bot.tree.command(name="matches", description="Get your top Shipmates recommendations.")
@app_commands.describe(public="Post matches in the configured matching channel instead of only showing them to you.")
async def slash_matches(interaction: discord.Interaction, public: bool = False) -> None:
    event = _event_for_interaction(interaction)
    if not event:
        await interaction.response.send_message("No Shipmates event is configured for this server.", ephemeral=True)
        return
    me = fetch_by_discord_user(str(interaction.user.id), event["event_id"])
    if not me:
        await interaction.response.send_message("No profile found. Run `/signup` first.", ephemeral=True)
        return
    ranked = top_matches(me, fetch_all(event["event_id"]), limit=5)
    summary = matches_summary(me["name"], ranked)
    if public and event.get("matching_channel_id") and interaction.guild:
        try:
            channel_id = int(event["matching_channel_id"])
        except (TypeError, ValueError):
            channel_id = 0
        channel = interaction.guild.get_channel(channel_id) if channel_id else None
        if channel and hasattr(channel, "send"):
            await channel.send(summary)
            await interaction.response.send_message("Posted your matches in the configured matching channel.", ephemeral=True)
            return
    await interaction.response.send_message(summary, ephemeral=True)


@bot.tree.command(name="event_status", description="Show Shipmates event setup for this Discord server.")
async def slash_event_status(interaction: discord.Interaction) -> None:
    event = _event_for_interaction(interaction)
    if not event:
        await interaction.response.send_message("No Shipmates event is configured for this server.", ephemeral=True)
        return
    status = "open" if event["signup_open"] else "closed"
    await interaction.response.send_message(
        f"**{event['event_name']}**\n"
        f"Signup: `{status}`\n"
        f"Participants: `{count_participants(event['event_id'])}`\n"
        f"Matching channel: `{event.get('matching_channel_id') or 'not set'}`",
        ephemeral=True,
    )


@bot.command(name="help_match")
async def help_match(ctx: commands.Context[Any]) -> None:
    await ctx.send(
        "Use `/signup` for the guided Discord form, `/profile` to inspect your profile, and `/matches` for recommendations.\n"
        "`!register <json>` is still available as a legacy development command."
    )


@bot.command(name="register")
async def register(ctx: commands.Context[Any], *, raw_json: str) -> None:
    event = _legacy_or_guild_event(ctx.guild)
    if not event:
        await ctx.send("No Shipmates event is configured.")
        return
    if not event["signup_open"]:
        await ctx.send(f"Signup is closed for **{event['event_name']}**.")
        return
    try:
        payload = json.loads(raw_json)
    except json.JSONDecodeError as exc:
        await ctx.send(f"Invalid JSON: {exc}")
        return

    missing = [field for field in REQUIRED_FIELDS if field not in payload]
    if missing:
        await ctx.send(f"Missing required fields: {', '.join(missing)}")
        return

    payload["participant_id"] = payload.get("participant_id") or str(uuid.uuid4())
    payload["event_id"] = event["event_id"]
    payload["discord_user_id"] = str(ctx.author.id)
    payload["profile_confidence"] = payload.get("profile_confidence", "medium")

    upsert_participant(payload)
    await ctx.send(f"Saved profile for **{payload['name']}**. Run `/matches` to see recommendations.")


@bot.command(name="whoami")
async def whoami(ctx: commands.Context[Any]) -> None:
    event = _legacy_or_guild_event(ctx.guild)
    participant = fetch_by_discord_user(str(ctx.author.id), event["event_id"] if event else None)
    if not participant:
        await ctx.send("No profile found. Use `/signup` first.")
        return
    await ctx.send(profile_summary(participant))


@bot.command(name="matches")
async def matches(ctx: commands.Context[Any]) -> None:
    event = _legacy_or_guild_event(ctx.guild)
    if not event:
        await ctx.send("No Shipmates event is configured.")
        return
    me = fetch_by_discord_user(str(ctx.author.id), event["event_id"])
    if not me:
        await ctx.send("No profile found. Use `/signup` first.")
        return
    ranked = top_matches(me, fetch_all(event["event_id"]), limit=5)
    await ctx.send(matches_summary(me["name"], ranked))


def run() -> None:
    init_db()
    token = os.environ.get("DISCORD_BOT_TOKEN")
    if not token:
        raise RuntimeError("DISCORD_BOT_TOKEN env var is required")
    bot.run(token)


if __name__ == "__main__":
    run()
