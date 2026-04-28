export function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of (header || "").split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (!rawKey) continue;
    cookies[rawKey] = decodeURIComponent(rawValue.join("="));
  }
  return cookies;
}

export function sessionCookie(sessionId: string): string {
  return `shipmates_session=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`;
}

export function stateCookie(state: string): string {
  return `shipmates_oauth_state=${encodeURIComponent(state)}; Path=/auth/discord; HttpOnly; SameSite=Lax; Max-Age=600`;
}

export function clearStateCookie(): string {
  return "shipmates_oauth_state=; Path=/auth/discord; HttpOnly; SameSite=Lax; Max-Age=0";
}
