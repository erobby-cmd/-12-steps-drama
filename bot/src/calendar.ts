import type { Env } from "./index";
import type { Intent } from "./claude";
import { fetchWithRetry } from "./retry";

interface ServiceAccount { client_email: string; private_key: string; token_uri?: string; }
interface TokenResponse { access_token: string; expires_in: number; }
export interface CalendarEvent {
  id?: string; summary?: string; htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(env: Env): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > nowSec + 60) return cachedToken.token;

  let sa: ServiceAccount;
  try { sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) as ServiceAccount; }
  catch { throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON אינו JSON תקין"); }

  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const header = { alg: "RS256", typ: "JWT" };
  const claims = { iss: sa.client_email, scope: "https://www.googleapis.com/auth/calendar", aud: tokenUri, exp: nowSec + 3600, iat: nowSec };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;

  const pem = sa.private_key.replace(/\\n/g, "\n");
  const pkcs8 = pemToBuffer(pem);
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const jwt = `${unsigned}.${bytesToB64url(new Uint8Array(sig))}`;

  const tokenResp = await fetchWithRetry(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  }, { label: "google-token" });

  if (!tokenResp.ok) throw new Error(`Google token ${tokenResp.status}: ${(await tokenResp.text()).slice(0, 200)}`);
  const td = await tokenResp.json() as TokenResponse;
  cachedToken = { token: td.access_token, expiresAt: nowSec + (td.expires_in || 3600) };
  return cachedToken.token;
}

export async function createEvent(intent: Intent, env: Env): Promise<CalendarEvent> {
  const token = await getAccessToken(env);
  const calId = encodeURIComponent(env.GOOGLE_CALENDAR_ID || "primary");
  const tz = intent.timezone || env.DEFAULT_TIMEZONE || "Asia/Jerusalem";
  const resp = await fetchWithRetry(
    `https://www.googleapis.com/calendar/v3/calendars/${calId}/events`,
    { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ summary: intent.summary, description: intent.description, start: { dateTime: intent.start, timeZone: tz }, end: { dateTime: intent.end, timeZone: tz } }) },
    { label: "calendar-create" },
  );
  if (!resp.ok) throw new Error(`Calendar create ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
  return resp.json() as Promise<CalendarEvent>;
}

export async function listEvents(intent: Intent, env: Env): Promise<CalendarEvent[]> {
  const token = await getAccessToken(env);
  const calId = encodeURIComponent(env.GOOGLE_CALENDAR_ID || "primary");
  const tz = intent.timezone || env.DEFAULT_TIMEZONE || "Asia/Jerusalem";
  const params = new URLSearchParams({ singleEvents: "true", orderBy: "startTime", maxResults: "20", timeZone: tz,
    timeMin: intent.range_start ? addZ(intent.range_start) : new Date().toISOString() });
  if (intent.range_end) params.set("timeMax", addZ(intent.range_end));
  const resp = await fetchWithRetry(
    `https://www.googleapis.com/calendar/v3/calendars/${calId}/events?${params}`,
    { headers: { Authorization: `Bearer ${token}` } },
    { label: "calendar-list" },
  );
  if (!resp.ok) throw new Error(`Calendar list ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
  const data = await resp.json() as { items?: CalendarEvent[] };
  return data.items || [];
}

function b64url(s: string): string { return bytesToB64url(new TextEncoder().encode(s)); }
function bytesToB64url(b: Uint8Array): string {
  let bin = ""; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function pemToBuffer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(body); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
function addZ(s: string): string { return /Z$|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`; }
