import { Hono } from "hono";
import { handleDiscordInteraction } from "./discord/interactions";
import { verifyDiscordRequest } from "./discord/verify";
import type { Env } from "./types";
import { webRoutes } from "./web/routes";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) => c.json({ ok: true }));

app.get("/styles.css", (c) => c.env.ASSETS.fetch(c.req.raw));

app.post("/discord/interactions", async (c) => {
  const body = await c.req.text();
  const valid = verifyDiscordRequest(
    body,
    c.req.header("X-Signature-Ed25519") || null,
    c.req.header("X-Signature-Timestamp") || null,
    c.env.DISCORD_PUBLIC_KEY
  );
  if (!valid) return c.text("Bad request signature", 401);
  const response = await handleDiscordInteraction(c.env, JSON.parse(body));
  return c.json(response);
});

app.route("/", webRoutes());

export default app;
