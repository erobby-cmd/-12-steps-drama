import type { Env } from "./index";
import { fetchWithRetry } from "./retry";

export type IntentAction = "create_event" | "list_events" | "chat";

export interface Intent {
  action: IntentAction;
  summary?: string;
  start?: string;
  end?: string;
  description?: string;
  range_start?: string;
  range_end?: string;
  timezone?: string;
  reply?: string;
}

const SYSTEM_PROMPT = `את/ה עוזרת אישית לניהול יומן בעברית. המשתמש שולח הודעות טקסט חופשיות, ואת/ה מחזיר/ה רק JSON תקני — ללא שום טקסט מחוץ ל-JSON, ללא markdown, ללא גדרות קוד.

בחר/י אחת משלוש הפעולות:

1) יצירת פגישה:
{"action":"create_event","summary":"תיאור","start":"YYYY-MM-DDTHH:mm:ss","end":"YYYY-MM-DDTHH:mm:ss","timezone":"Asia/Jerusalem","description":"(אופציונלי)"}

2) הצגת אירועים:
{"action":"list_events","range_start":"YYYY-MM-DDTHH:mm:ss","range_end":"YYYY-MM-DDTHH:mm:ss","timezone":"Asia/Jerusalem"}

3) שיחה כללית:
{"action":"chat","reply":"תשובה קצרה"}

כללים:
- תאריכים יחסיים ("מחר","רביעי הקרוב") — חשב לפי תאריך-ההווה המסופק.
- ברירת מחדל לאורך פגישה: שעה. לשעה: 10:00.
- אזור זמן תמיד Asia/Jerusalem אלא אם נאמר אחרת.
- JSON בלבד — שום דבר אחר.`;

export async function parseIntent(text: string, env: Env): Promise<Intent> {
  const now = new Date();
  const userPrompt = [
    `תאריך/שעה עכשיו (UTC): ${now.toISOString()}`,
    `תאריך/שעה עכשיו (ירושלים): ${now.toLocaleString("he-IL", { timeZone: env.DEFAULT_TIMEZONE || "Asia/Jerusalem" })}`,
    "",
    "הודעת המשתמש:",
    text,
  ].join("\n");

  const resp = await fetchWithRetry(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-5",
        max_tokens: 512,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userPrompt }],
      }),
    },
    { label: "claude" },
  );

  if (!resp.ok) throw new Error(`Claude API ${resp.status}: ${(await resp.text()).slice(0, 200)}`);

  const data = await resp.json() as { content?: Array<{ type: string; text?: string }> };
  const raw = data.content?.find((c) => c.type === "text")?.text?.trim();
  if (!raw) throw new Error("Claude החזירה תשובה ריקה");

  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  let parsed: Intent;
  try { parsed = JSON.parse(cleaned) as Intent; }
  catch { throw new Error(`Claude החזירה JSON לא תקין: ${raw.slice(0, 120)}`); }

  if (!parsed.action) throw new Error("Claude לא החזירה שדה action");
  return parsed;
}
