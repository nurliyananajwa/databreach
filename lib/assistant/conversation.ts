import { TYPE_LABEL, INCIDENT_TYPES, type IncidentType } from "../incidents";
import { ANSWERS, STARTERS, type Answer, type Topic } from "./answers";
import { matchingDataSets } from "./data-sets";
import type { Understand } from "./understand";
import { readWhen } from "./when";
import { ANSWERS_MS, WORDS, languageOf, type Lang } from "./words";

// What the assistant says next. A plain function: no network, no storage, no clock of
// its own, so the whole conversation can be tested without a browser. It returns the
// new state; the page keeps it in memory only, and it is gone when the page closes.

/** What the assistant fills in on the report form. It never sends the report. */
export type Draft = { title: string; description: string; type: IncidentType | ""; date: string; time: string; sets: string[] };
type Step = "idle" | "more" | "type" | "when" | "sets" | "done" | "review";
/** `draft` is what the form holds now, so anything the person typed there counts too. */
export type Chat = { step: Step; draft: Draft; day?: string; /** The language it answers in: that of the last clear message. */ lang: Lang };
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
export const NEW_CHAT: Chat = { step: "idle", draft: EMPTY_DRAFT, lang: "en" };
export const HELLO: Bot = {
  text: "Hi, I can help you report a data breach. Tell me what happened in your own words, in English or Malay. You can also ask me a question.",
  choices: STARTERS.map((t) => ask(t)),
};

function ask(topic: Topic, lang: Lang = "en"): Choice { return { label: (lang === "ms" ? ANSWERS_MS[topic] : ANSWERS[topic]).ask!, say: { kind: "ask", topic } }; }
/** Above this the assistant says "quite sure". Checked in ai/report-helper/runs/6-is-it-honest.txt. */
const QUITE_SURE = 0.9;
const typeChoice = (type: IncidentType): Choice => ({ label: TYPE_LABEL[type], say: { kind: "type", type } });
const ALL_TYPES = INCIDENT_TYPES.map(typeChoice);
const YES = /^(?:yes|yeah|yep|yup|correct|right|that'?s right|ok|okay|ya|yer|betul|btul|sure)\b[\s.!]*$/i;
const NO = /^(?:no|nope|not really|wrong|tak|tidak|bukan|salah)\b[\s.!]*$/i;
const SKIP = /^(?:skip|none|nothing|nothing yet|not yet|no|nope|not sure|i don'?t know|don'?t know|idk|tak|tak pasti|tidak pasti|tak tahu|belum|tiada|tak ada)\b[\s.!]*$/i;
const QUESTION = /\?|^(?:what|who|when|where|why|how|which|can|could|do|does|is|are|will|should|must|apa|siapa|bila|mana|kenapa|macam mana|bagaimana|berapa|boleh|perlu|adakah)\b/i;

const lookup = (sets: Context["sets"], ids: string[]) => sets.filter((s) => ids.includes(s.id)).map((s) => s.name);
const join = (names: string[], and: string) => names.length > 1 ? `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}` : names[0];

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
  if (say.kind === "text") chat = { ...chat, lang: languageOf(say.text, chat.lang) };
  const { lang } = chat, T = WORDS[lang];
  const fill: Partial<Draft> = {};
  const set = (part: Partial<Draft>) => { Object.assign(fill, part); chat = { ...chat, draft: { ...chat.draft, ...part } }; };
  const go = (step: Step, day?: string) => { chat = { ...chat, step, day }; };
  const end = (...bot: Bot[]): Turn => ({ chat, bot, fill });

  // ---- the question for each step ----
  const askWhen: Bot = {
    text: T.askWhen,
    choices: [{ label: T.justNow, say: { kind: "now" } }],
  };
  const askSets = (): Bot => {
    const found = matchingDataSets(chat.draft.description, ctx.sets);
    const names = join(found.map((f) => f.name), T.and);
    const others = ctx.sets.filter((s) => !found.some((f) => f.id === s.id)).slice(0, 6 - found.length);
    return {
      text: found.length ? T.sounds(names) : T.whichData,
      choices: [
        ...(found.length ? [{ label: T.yesSets(names), say: { kind: "sets", ids: found.map((f) => f.id) } as Say }] : []),
        ...others.map((s): Choice => ({ label: s.name, say: { kind: "sets", ids: [s.id] } })),
        { label: T.notSure, say: { kind: "skip" } },
      ],
    };
  };
  const askDone: Bot = { text: T.askDone, choices: [{ label: T.nothingYet, say: { kind: "skip" } }] };
  const askType = (message: string): Bot => {
    const u = ctx.understand(message);
    if (!u.type) return { text: T.unsureType, choices: [...u.types.map(typeChoice), { label: T.allKinds, say: { kind: "types" } }] };
    const what = u.type === "other" ? T.looksOther : T.looksLike(TYPE_LABEL[u.type]);
    return { text: `${what} ${u.sure >= QUITE_SURE ? T.verySure : T.lessSure}`, choices: [{ label: T.right, say: { kind: "type", type: u.type } }, { label: T.showAll, say: { kind: "types" } }] };
  };
  const finish = (): Bot => ({ text: T.finish, link: { href: "#rep-top", label: T.checkForm } });
  /** Asks for the next thing that is still missing. */
  const next = (): Bot => {
    const d = chat.draft;
    if (d.description.length < 10) { go("more"); return { text: T.more }; }
    if (!d.type) { go("type"); return askType(d.description); }
    if (!d.date || !d.time) { go("when"); return askWhen; }
    if (chat.step !== "sets" && chat.step !== "done" && chat.step !== "review" && ctx.sets.length && !d.sets.length) { go("sets"); return askSets(); }
    if (chat.step !== "done" && chat.step !== "review") { go("done"); return askDone; }
    go("review"); return finish();
  };
  /** Repeats the open question after answering something else. */
  const again = (): Bot | null => chat.step === "type" ? askType(chat.draft.description) : chat.step === "when" ? askWhen : chat.step === "sets" ? askSets() : chat.step === "done" ? askDone : null;
  const answer = (topic: Topic): Turn => {
    const a = ANSWERS[topic], my = lang === "ms" ? ANSWERS_MS[topic] : null;
    const bot: Bot = { text: my?.text ?? a.text, source: a.source, link: a.link && { ...a.link, label: my?.link ?? a.link.label }, ...(topic === "off_topic" && chat.step === "idle" ? { choices: STARTERS.map((t) => ask(t, lang)) } : {}) };
    const back = again();
    return end(bot, ...(back ? [{ ...back, text: `${T.back} ${back.text}` }] : []));
  };
  const describe = (text: string): Bot => {
    const first = !chat.draft.description;
    const joined = first ? text : `${chat.draft.description}\n${text}`;
    if (joined.length > 4000) return { text: T.full };
    set({ description: joined, ...(chat.draft.title.length >= 10 ? {} : { title: titleFrom(joined.replace(/\n/g, " ")) }) });
    return chat.step === "review" ? { text: T.added } : next();
  };
  const gotWhen = (date: string, time: string): Turn => {
    set({ date, time });
    const at = new Intl.DateTimeFormat(lang === "ms" ? "ms-MY" : "en-MY", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" }).format(new Date(`${date}T${time}:00+08:00`));
    const q = next();
    return end({ ...q, text: `${T.got(at)} ${q.text}` });
  };

  // ---- buttons ----
  switch (say.kind) {
    case "ask": return answer(say.topic);
    case "start": return end({ text: T.start });
    case "types": return end({ text: T.whichKind, choices: ALL_TYPES });
    case "type": set({ type: say.type }); return end(next());
    case "when": return gotWhen(say.date, say.time);
    case "now": { const w = readWhen("now", ctx.now); return w.ok ? gotWhen(w.date, w.time) : end(askWhen); }
    case "sets": set({ sets: [...new Set([...chat.draft.sets, ...say.ids])] }); go("sets"); return end(next());
    case "skip": return end(next());
  }

  // ---- typed messages ----
  const { text, hidden } = hidePersonalData(say.text.trim());
  const warn = (t: Turn): Turn => hidden ? { ...t, bot: [{ text: T.hid }, ...t.bot] } : t;
  if (!text) return end();
  const u = ctx.understand(text);
  // While the assistant waits for an answer, only a clear question interrupts it.
  const asking = u.kind === "question" && QUESTION.test(text);

  if (chat.step === "type") {
    const named = INCIDENT_TYPES.find((t) => TYPE_LABEL[t].toLowerCase() === text.toLowerCase());
    const guess = ctx.understand(chat.draft.description).type;
    if (named || (guess && YES.test(text))) { set({ type: named ?? guess! }); return end(next()); }
    if (NO.test(text)) return end({ text: T.noProblem, choices: ALL_TYPES });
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
      return end({ text: T.half, choices: [am, pm].map((time) => ({ label: time === am ? `${w.hour} ${lang === "ms" ? "pagi" : "am"}` : `${w.hour} ${lang === "ms" ? "petang" : "pm"}`, say: { kind: "text", text: `${w.date} ${time}` } })) });
    }
    if (w.need === "time") { go("when", w.date); return end({ text: T.time }); }
    if (w.need === "past") return end({ ...askWhen, text: T.future });
    return end({ ...askWhen, text: T.unread });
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
      return end({ ...q, text: `${T.ticked(join(lookup(ctx.sets, ids), T.and))} ${q.text}` });
    }
    return end({ ...askSets(), text: T.noSet });
  }
  if (chat.step === "done") {
    if (SKIP.test(text)) return end(next());
    if (asking) return answer(u.topic!);
    set({ description: `${chat.draft.description}\n${T.done}: ${text}`.slice(0, 4000) });
    return warn(end(next()));
  }

  // idle, more or review: a report, a question, or neither
  if (u.kind === "question" && !(chat.step === "more" && !QUESTION.test(text))) return answer(u.topic!);
  if (u.kind === "report" || chat.step === "more") return warn(end(describe(text)));
  return end({ text: T.didYouMean, choices: [...u.topics.filter((t) => ANSWERS[t].ask).slice(0, 3).map((t) => ask(t, lang)), { label: T.wantReport, say: { kind: "start" } }] });
}
