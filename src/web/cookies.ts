export function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of (header || "").split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (!rawKey) continue;
    cookies[rawKey] = decodeURIComponent(rawValue.join("="));
  }
  return cookies;
}

function secureAttribute(secure: boolean): string {
  return secure ? "; Secure" : "";
}

export function secureCookiesForUrl(url: string): boolean {
  return new URL(url).protocol === "https:";
}

export function sessionCookie(sessionId: string, secure: boolean): string {
  return `shipmates_session=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secureAttribute(secure)}`;
}

export function stateCookie(state: string, secure: boolean): string {
  return `shipmates_oauth_state=${encodeURIComponent(state)}; Path=/auth/discord; HttpOnly; SameSite=Lax; Max-Age=600${secureAttribute(secure)}`;
}

export function clearStateCookie(secure: boolean): string {
  return `shipmates_oauth_state=; Path=/auth/discord; HttpOnly; SameSite=Lax; Max-Age=0${secureAttribute(secure)}`;
}
