import { TYPE_LABEL, INCIDENT_TYPES, type IncidentType } from "../incidents";
import { ANSWERS, STARTERS, type Answer, type Topic } from "./answers";
import { matchingDataSets } from "./data-sets";
import type { Understand } from "./understand";
import { readWhen } from "./when";

// What the assistant says next. A plain function: no network, no storage, no clock of
// its own, so the whole conversation can be tested without a browser. It returns the
// new state; the page keeps it in memory only, and it is gone when the page closes.

/** What the assistant fills in on the report form. It never sends the report. */
export type Draft = { title: string; description: string; type: IncidentType | ""; date: string; time: string; sets: string[] };
type Step = "idle" | "more" | "type" | "when" | "sets" | "done" | "review";
/** `draft` is what the form holds now, so anything the person typed there counts too. */
export type Chat = { step: Step; draft: Draft; day?: string };
export type Choice = { label: string; say: Say };
/** A typed message, or a button. */
export type Say =
  | { kind: "text"; text: string }
  | { kind: "ask"; topic: Topic } | { kind: "start" }
  | { kind: "type"; type: IncidentType } | { kind: "types" }
  | { kind: "when"; date: string; time: string } | { kind: "now" }
  | { kind: "sets"; ids: string[] } | { kind: "skip" };
export type Bot = { text: string; source?: string; link?: Answer["link"]; choices?: Choice[] };
export type Turn = { chat: Chat; bot: Bot[]; /** The parts of the form this turn changed. */ fill: Partial<Draft> };
export type Context = { now: number; sets: { id: string; name: string }[]; understand: Understand };

export const EMPTY_DRAFT: Draft = { title: "", description: "", type: "", date: "", time: "", sets: [] };
export const NEW_CHAT: Chat = { step: "idle", draft: EMPTY_DRAFT };
export const HELLO: Bot = {
  text: "Hi, I can help you report a data breach. Tell me what happened in your own words, in English or Malay. You can also ask me a question.",
  choices: STARTERS.map(ask),
};

function ask(topic: Topic): Choice { return { label: ANSWERS[topic].ask!, say: { kind: "ask", topic } }; }
const typeChoice = (type: IncidentType): Choice => ({ label: TYPE_LABEL[type], say: { kind: "type", type } });
const ALL_TYPES = INCIDENT_TYPES.map(typeChoice);
const YES = /^(?:yes|yeah|yep|yup|correct|right|that'?s right|ok|okay|ya|yer|betul|btul|sure)\b[\s.!]*$/i;
const NO = /^(?:no|nope|not really|wrong|tak|tidak|bukan|salah)\b[\s.!]*$/i;
const SKIP = /^(?:skip|none|nothing|nothing yet|not yet|no|nope|not sure|i don'?t know|don'?t know|idk|tak|tak pasti|tidak pasti|tak tahu|belum|tiada|tak ada)\b[\s.!]*$/i;
const QUESTION = /\?|^(?:what|who|when|where|why|how|which|can|could|do|does|is|are|will|should|must|apa|siapa|bila|mana|kenapa|macam mana|bagaimana|berapa|boleh|perlu|adakah)\b/i;

const lookup = (sets: Context["sets"], ids: string[]) => sets.filter((s) => ids.includes(s.id)).map((s) => s.name);
const join = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];

/** Hides values that look like real personal data (IC, phone or card numbers, emails),
 *  so they never reach the report form from here. Dates are left alone. */
export function hidePersonalData(text: string): { text: string; hidden: boolean } {
  const out = text
    .replace(/[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[a-z]{2,}/gi, "[email hidden]")
    .replace(/(?<!\d)(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}-\d{4})(?![\d-])|\+?\d(?:[ -]?\d){6,}/g, (n, date) => date ? n : "[number hidden]");
  return { text: out, hidden: out !== text };
}

/** The first sentence, short enough for the one-line summary. */
function titleFrom(text: string) {
  const first = text.replace(/\s+/g, " ").trim().split(/(?<=[a-z\])])[.!?](?:\s|$)|\n/i)[0].trim();
  const short = first.length <= 90 ? first : `${first.slice(0, 90).replace(/\s+\S*$/, "")}…`;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function reply(chat: Chat, say: Say, ctx: Context): Turn {
  const fill: Partial<Draft> = {};
  const set = (part: Partial<Draft>) => { Object.assign(fill, part); chat = { ...chat, draft: { ...chat.draft, ...part } }; };
  const go = (step: Step, day?: string) => { chat = { ...chat, step, day }; };
  const end = (...bot: Bot[]): Turn => ({ chat, bot, fill });

  // ---- the question for each step ----
  const askWhen: Bot = {
    text: "When did you or the business find out? For example \"today 10:30am\" or \"semalam 3 petang\".",
    choices: [{ label: "Just now", say: { kind: "now" } }],
  };
  const askSets = (): Bot => {
    const found = matchingDataSets(chat.draft.description, ctx.sets);
    const others = ctx.sets.filter((s) => !found.some((f) => f.id === s.id)).slice(0, 6 - found.length);
    return {
      text: found.length ? `Which data was involved? It sounds like ${join(found.map((f) => f.name))}.` : "Which data was involved? Pick one, or skip this if you don't know.",
      choices: [
        ...(found.length ? [{ label: `Yes, ${join(found.map((f) => f.name))}`, say: { kind: "sets", ids: found.map((f) => f.id) } as Say }] : []),
        ...others.map((s): Choice => ({ label: s.name, say: { kind: "sets", ids: [s.id] } })),
        { label: "I'm not sure", say: { kind: "skip" } },
      ],
    };
  };
  const askDone: Bot = { text: "Last one: what have you done about it so far, if anything?", choices: [{ label: "Nothing yet", say: { kind: "skip" } }] };
  const askType = (message: string): Bot => {
    const u = ctx.understand(message);
    const sure = `${Math.min(99, Math.round(u.sure * 100))}% sure`;
    if (u.type === "other") return { text: `This doesn't seem to fit the main kinds of breach, so I'd put it under "Other". I'm about ${sure}. Is that right?`, choices: [{ label: "Yes, that's right", say: { kind: "type", type: "other" } }, { label: "No, show all kinds", say: { kind: "types" } }] };
    if (u.type) return { text: `This looks like "${TYPE_LABEL[u.type]}". I'm about ${sure}. Is that right?`, choices: [{ label: "Yes, that's right", say: { kind: "type", type: u.type } }, { label: "No, show all kinds", say: { kind: "types" } }] };
    return { text: "I'm not sure what kind of breach this is. These are the closest. Which one fits?", choices: [...u.types.map(typeChoice), { label: "Show all kinds", say: { kind: "types" } }] };
  };
  const finish = (): Bot => ({ text: "Thank you. The report form is filled in. Please check it, change anything that's wrong, then press Send report. I can't send it for you.", link: { href: "#rep-top", label: "Check the form" } });
  /** Asks for the next thing that is still missing. */
  const next = (): Bot => {
    const d = chat.draft;
    if (d.description.length < 10) { go("more"); return { text: "Tell me a little more. What happened, and to which data?" }; }
    if (!d.type) { go("type"); return askType(d.description); }
    if (!d.date || !d.time) { go("when"); return askWhen; }
    if (chat.step !== "sets" && chat.step !== "done" && chat.step !== "review" && ctx.sets.length && !d.sets.length) { go("sets"); return askSets(); }
    if (chat.step !== "done" && chat.step !== "review") { go("done"); return askDone; }
    go("review"); return finish();
  };
  /** Repeats the open question after answering something else. */
  const again = (): Bot | null => chat.step === "type" ? askType(chat.draft.description) : chat.step === "when" ? askWhen : chat.step === "sets" ? askSets() : chat.step === "done" ? askDone : null;
  const answer = (topic: Topic): Turn => {
    const a = ANSWERS[topic];
    const bot: Bot = { text: a.text, source: a.source, link: a.link, ...(topic === "off_topic" && chat.step === "idle" ? { choices: STARTERS.map(ask) } : {}) };
    const back = again();
    return end(bot, ...(back ? [{ ...back, text: `Back to your report. ${back.text}` }] : []));
  };
  const describe = (text: string): Bot => {
    const first = !chat.draft.description;
    const joined = first ? text : `${chat.draft.description}\n${text}`;
    if (joined.length > 4000) return { text: "The description is full (4,000 characters). Please shorten it in the form." };
    set({ description: joined, ...(chat.draft.title.length >= 10 ? {} : { title: titleFrom(joined.replace(/\n/g, " ")) }) });
    return chat.step === "review" ? { text: "I added that to the description. Please check the form before you send it." } : next();
  };
  const gotWhen = (date: string, time: string): Turn => {
    set({ date, time });
    const at = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" }).format(new Date(`${date}T${time}:00+08:00`));
    const q = next();
    return end({ ...q, text: `Got it: ${at}. ${q.text}` });
  };

  // ---- buttons ----
  switch (say.kind) {
    case "ask": return answer(say.topic);
    case "start": return end({ text: "OK. What happened? For example \"I sent the payroll file to the wrong client\"." });
    case "types": return end({ text: "Which kind fits best?", choices: ALL_TYPES });
    case "type": set({ type: say.type }); return end(next());
    case "when": return gotWhen(say.date, say.time);
    case "now": { const w = readWhen("now", ctx.now); return w.ok ? gotWhen(w.date, w.time) : end(askWhen); }
    case "sets": set({ sets: [...new Set([...chat.draft.sets, ...say.ids])] }); go("sets"); return end(next());
    case "skip": return end(next());
  }

  // ---- typed messages ----
  const { text, hidden } = hidePersonalData(say.text.trim());
  const warn = (t: Turn): Turn => hidden ? { ...t, bot: [{ text: "I hid something that looked like real personal data. Please describe the data instead, for example \"the client's phone number\"." }, ...t.bot] } : t;
  if (!text) return end();
  const u = ctx.understand(text);
  // While the assistant waits for an answer, only a clear question interrupts it.
  const asking = u.kind === "question" && QUESTION.test(text);

  if (chat.step === "type") {
    const named = INCIDENT_TYPES.find((t) => TYPE_LABEL[t].toLowerCase() === text.toLowerCase());
    const guess = ctx.understand(chat.draft.description).type;
    if (named || (guess && YES.test(text))) { set({ type: named ?? guess! }); return end(next()); }
    if (NO.test(text)) return end({ text: "No problem. Which kind fits best?", choices: ALL_TYPES });
    if (asking) return answer(u.topic!);
    return warn(end(describe(text)));
  }
  if (chat.step === "when") {
    const w = readWhen(say.text, ctx.now, chat.day);
    if (w.ok) return gotWhen(w.date, w.time);
    if (asking) return answer(u.topic!);
    if (w.need === "half") {
      const [h, m] = w.hour!.split(":"), pad = (n: number) => String(n).padStart(2, "0");
      const am = `${pad(+h % 12)}:${m}`, pm = `${pad(+h % 12 + 12)}:${m}`;
      go("when", w.date);
      return end({ text: "Is that in the morning or the afternoon?", choices: [am, pm].map((time) => ({ label: time === am ? `${w.hour} am` : `${w.hour} pm`, say: { kind: "text", text: `${w.date} ${time}` } })) });
    }
    if (w.need === "time") { go("when", w.date); return end({ text: "About what time was that? For example \"3pm\"." }); }
    if (w.need === "past") return end({ ...askWhen, text: "That time hasn't come yet. When did you or the business find out?" });
    return end({ ...askWhen, text: "Sorry, I couldn't read that as a date and time. Try \"today 10:30am\", or set it in the form." });
  }
  if (chat.step === "sets") {
    const found = ctx.sets.filter((s) => s.name.toLowerCase() === text.toLowerCase());
    const ids = (found.length ? found : matchingDataSets(text, ctx.sets)).map((s) => s.id);
    const offered = matchingDataSets(chat.draft.description, ctx.sets).map((s) => s.id);
    if (YES.test(text) && offered.length) { set({ sets: offered }); return end(next()); }
    if (SKIP.test(text)) return end(next());
    if (asking) return answer(u.topic!);
    if (ids.length) {
      set({ sets: ids }); const q = next();
      return end({ ...q, text: `I ticked ${join(lookup(ctx.sets, ids))}. ${q.text}` });
    }
    return end({ ...askSets(), text: "I couldn't match that to a data set. Pick one of these, or skip it." });
  }
  if (chat.step === "done") {
    if (SKIP.test(text)) return end(next());
    if (asking) return answer(u.topic!);
    set({ description: `${chat.draft.description}\nDone so far: ${text}`.slice(0, 4000) });
    return warn(end(next()));
  }

  // idle, more or review: a report, a question, or neither
  if (u.kind === "question" && !(chat.step === "more" && !QUESTION.test(text))) return answer(u.topic!);
  if (u.kind === "report" || chat.step === "more") return warn(end(describe(text)));
  return end({ text: "I'm not sure I understood. Did you mean one of these?", choices: [...u.topics.filter((t) => ANSWERS[t].ask).slice(0, 3).map(ask), { label: "I want to report a breach", say: { kind: "start" } }] });
}
