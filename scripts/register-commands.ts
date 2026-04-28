const applicationId = process.env.DISCORD_APPLICATION_ID;
const botToken = process.env.DISCORD_BOT_TOKEN;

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
    description: "Get your private Shipmates recommendations."
  },
  {
    name: "event_status",
    description: "Show Shipmates event setup for this Discord server."
  }
];

const response = await fetch(`https://discord.com/api/v10/applications/${applicationId}/commands`, {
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

console.log(`Registered ${commands.length} Shipmates commands.`);

export {};
