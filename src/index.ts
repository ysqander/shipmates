import { Hono } from "hono";
import { handleDiscordInteraction } from "./discord/interactions";
import { verifyDiscordRequest } from "./discord/verify";
import type { Env } from "./types";
import { webRoutes } from "./web/routes";

const app = new Hono<{ Bindings: Env }>();
const MAX_DISCORD_INTERACTION_BYTES = 64 * 1024;

async function readLimitedBody(request: Request, maxBytes: number): Promise<string | null> {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > maxBytes) return null;
  if (!request.body) return "";

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytesRead = 0;
  let body = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytesRead += value.byteLength;
    if (bytesRead > maxBytes) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }

  body += decoder.decode();
  return body;
}

app.get("/health", (c) => c.json({ ok: true }));

app.get("/styles.css", (c) => c.env.ASSETS.fetch(c.req.raw));
app.get("/cover-web-ui.png", (c) => c.env.ASSETS.fetch(c.req.raw));

app.post("/discord/interactions", async (c) => {
  const body = await readLimitedBody(c.req.raw, MAX_DISCORD_INTERACTION_BYTES);
  if (body === null) return c.text("Discord interaction payload is too large", 413);
  const valid = verifyDiscordRequest(
    body,
    c.req.header("X-Signature-Ed25519") || null,
    c.req.header("X-Signature-Timestamp") || null,
    c.env.DISCORD_PUBLIC_KEY
  );
  if (!valid) return c.text("Bad request signature", 401);
  try {
    const response = await handleDiscordInteraction(c.env, JSON.parse(body));
    return c.json(response);
  } catch (error) {
    if (error instanceof SyntaxError) return c.text("Invalid Discord interaction JSON", 400);
    console.error(JSON.stringify({ message: "discord_interaction_failed", error: error instanceof Error ? error.message : String(error) }));
    return c.text("Discord interaction failed", 500);
  }
});

app.route("/", webRoutes());

export default app;
