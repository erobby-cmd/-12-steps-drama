import { parseIntent } from "./claude";
import { createEvent, listEvents } from "./calendar";
import { sendMessage, sendTyping } from "./telegram";

export interface Env {
  ANTHROPIC_API_KEY: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  GOOGLE_SERVICE_ACCOUNT_JSON: string;
  GOOGLE_CALENDAR_ID: string;
  DEFAULT_TIMEZONE: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "GET") return new Response("secretary-bot ok", { status: 200 });
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!env.TELEGRAM_WEBHOOK_SECRET || secret !== env.TELEGRAM_WEBHOOK_SECRET)
      return new Response("Unauthorized", { status: 401 });

    let update: TelegramUpdate;
    try { update = await request.json() as TelegramUpdate; }
    catch { return new Response("Bad Request", { status: 400 }); }

    ctx.waitUntil(handleUpdate(update, env));
    return new Response("OK", { status: 200 });
  },
};

interface TelegramUpdate { message?: TelegramMessage; edited_message?: TelegramMessage; }
interface TelegramMessage { text?: string; chat: { id: number }; message_id: number; }

async function handleUpdate(update: TelegramUpdate, env: Env): Promise<void> {
  const message = update.message || update.edited_message;
  if (!message?.text || !message.chat?.id) return;

  const chatId = message.chat.id;
  const replyTo = message.message_id;
  const text = message.text.trim();

  if (text === "/start" || text === "/help") {
    await sendMessage(chatId, "שלום! אני המזכירה 🤖\n\nדוגמאות:\n• קבע לי פגישה עם דני ביום רביעי ב-10\n• מה יש לי ביומן השבוע?\n• תקבעי שיחה מחר ב-15:30 לחצי שעה", env, replyTo);
    return;
  }

  try {
    await sendTyping(chatId, env);
    const intent = await parseIntent(text, env);

    switch (intent.action) {
      case "create_event": {
        if (!intent.summary || !intent.start || !intent.end) throw new Error("חסרים פרטים ליצירת פגישה");
        const event = await createEvent(intent, env);
        const when = fmt(intent.start, env.DEFAULT_TIMEZONE);
        const link = event.htmlLink ? `\n${event.htmlLink}` : "";
        await sendMessage(chatId, `✅ קבעתי: "${intent.summary}"\n📅 ${when}${link}`, env, replyTo);
        break;
      }
      case "list_events": {
        const events = await listEvents(intent, env);
        if (!events.length) { await sendMessage(chatId, "אין אירועים בטווח שביקשת.", env, replyTo); break; }
        const lines = events.map((e) => `• ${fmt(e.start?.dateTime || e.start?.date || "", env.DEFAULT_TIMEZONE)} — ${e.summary || "(ללא כותרת)"}`);
        await sendMessage(chatId, `📅 אירועים:\n${lines.join("\n")}`, env, replyTo);
        break;
      }
      default:
        await sendMessage(chatId, intent.reply || 'לא הבנתי. נסה "קבע פגישה..." או "מה יש לי ביומן?"', env, replyTo);
    }
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    console.error("handleUpdate error:", raw);
    await sendMessage(chatId, friendlyError(raw), env, replyTo);
  }
}

function fmt(iso: string, tz: string): string {
  if (!iso) return "";
  try { return new Date(iso).toLocaleString("he-IL", { timeZone: tz || "Asia/Jerusalem", dateStyle: "full", timeStyle: "short" }); }
  catch { return iso; }
}

function friendlyError(raw: string): string {
  if (/401|403/.test(raw) && /calendar/i.test(raw)) return "⚠️ אין לי הרשאה ליומן. ודא שה-Service Account שותף ביומן עם הרשאת 'Make changes to events'.";
  if (/401/.test(raw) && /claude/i.test(raw)) return "⚠️ מפתח ה-Anthropic לא תקין. בדוק את ANTHROPIC_API_KEY.";
  if (/429/.test(raw)) return "⚠️ עומס על ה-API. נסה שוב בעוד רגע.";
  if (/GOOGLE_SERVICE_ACCOUNT/i.test(raw)) return "⚠️ הגדרת ה-Service Account פגומה.";
  if (/JSON/i.test(raw) && /claude/i.test(raw)) return "⚠️ לא הצלחתי להבין את הבקשה. נסה לנסח אחרת, למשל: 'קבע פגישה עם דני ברביעי ב-10'.";
  if (/חסרים פרטים/.test(raw)) return "⚠️ חסרים פרטים — הוסף כותרת, תאריך ושעה.";
  return `⚠️ שגיאה: ${raw}`;
}
