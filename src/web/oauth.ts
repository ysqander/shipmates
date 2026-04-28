import type { Env } from "../types";

const DISCORD_API = "https://discord.com/api/v10";
const MANAGE_GUILD_PERMISSION = 0x20;

export type DiscordUser = {
  id: string;
  username: string;
};

export type DiscordGuild = {
  id: string;
  name: string;
  owner?: boolean;
  permissions?: string;
};

export async function exchangeCode(env: Env, code: string): Promise<string> {
  const body = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    client_secret: env.DISCORD_CLIENT_SECRET,
    grant_type: "authorization_code",
    code,
    redirect_uri: env.DISCORD_REDIRECT_URI
  });
  const response = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  if (!response.ok) throw new Error("Discord token exchange failed");
  const token = (await response.json()) as { access_token: string };
  return token.access_token;
}

export async function discordJson<T>(path: string, accessToken: string): Promise<T> {
  const response = await fetch(`${DISCORD_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!response.ok) throw new Error(`Discord API request failed: ${path}`);
  return response.json();
}

export function manageableGuilds(guilds: DiscordGuild[]): Array<{ id: string; name: string }> {
  return guilds
    .filter((guild) => guild.owner || (Number(guild.permissions || 0) & MANAGE_GUILD_PERMISSION) !== 0)
    .map((guild) => ({ id: guild.id, name: guild.name || "Unnamed server" }));
}

export function discordInstallUrl(env: Env, guildId: string): string {
  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    scope: "applications.commands",
    guild_id: guildId,
    disable_guild_select: "true"
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}
