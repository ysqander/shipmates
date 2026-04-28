const applicationId = process.env.DISCORD_APPLICATION_ID;
const botToken = process.env.DISCORD_BOT_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;

if (!applicationId || !botToken) {
  throw new Error("DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN are required");
}

const commands = [
  {
    name: "signup",
    description: "Create or edit your hackathon matching profile."
  },
  {
    name: "profile",
    description: "Show your saved Shipmates profile."
  },
  {
    name: "matches",
    description: "Get your latest published Shipmates team suggestions."
  },
  {
    name: "matching_round",
    description: "Preview, publish, or inspect organizer-controlled matching rounds.",
    options: [
      {
        type: 1,
        name: "preview",
        description: "Preview whether the current event is ready for a matching round."
      },
      {
        type: 1,
        name: "publish",
        description: "Publish a new matching round from the current confirmed profiles."
      },
      {
        type: 1,
        name: "status",
        description: "Show the latest published matching round."
      }
    ]
  },
  {
    name: "event_status",
    description: "Show Shipmates event setup for this Discord server."
  }
];

const route = guildId
  ? `https://discord.com/api/v10/applications/${applicationId}/guilds/${guildId}/commands`
  : `https://discord.com/api/v10/applications/${applicationId}/commands`;

const response = await fetch(route, {
  method: "PUT",
  headers: {
    Authorization: `Bot ${botToken}`,
    "Content-Type": "application/json"
  },
  body: JSON.stringify(commands)
});

if (!response.ok) {
  throw new Error(`Command registration failed: ${response.status} ${await response.text()}`);
}

console.log(`Registered ${commands.length} Shipmates commands${guildId ? ` for guild ${guildId}` : " globally"}.`);

export {};
