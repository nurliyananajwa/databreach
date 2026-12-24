// Reads a date and time written in ordinary English or Malay ("yesterday 3pm",
// "semalam pukul 3 petang", "2 hours ago", "24/12 10:30"), in Malaysian time.
// Rules, not the AI: a wrong time would start the 72-hour clock wrongly.

export type When =
  | { ok: true; date: string; time: string }
  | { ok: false; need: "time" | "half" | "past" | "unknown"; date?: string; hour?: string };

const DAY = 864e5, KL = 8 * 36e5;
const MONTHS = ["jan", "feb", "mar|mac", "apr", "may|mei", "jun", "jul", "aug|ogos|ogo", "sep", "oct|okt", "nov", "dec|dis"];
const WEEKDAYS = ["sunday|ahad", "monday|isnin", "tuesday|selasa", "wednesday|rabu", "thursday|khamis", "friday|jumaat", "saturday|sabtu"];
const pad = (n: number) => String(n).padStart(2, "0");
// A clock moved to Malaysian time, read with the UTC functions.
const local = (ms: number) => new Date(ms + KL);
const dateOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const timeOf = (d: Date) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;

function readDate(t: string, now: number): { date?: string; rest: string } {
  const today = local(now);
  const cut = (m: RegExpMatchArray, date: string) => ({ date, rest: t.replace(m[0], " ") });
  const make = (y: number, m: number, d: number) => {
    const x = new Date(Date.UTC(y, m, d));
    return x.getUTCMonth() === m && x.getUTCDate() === d ? dateOf(x) : undefined;
  };
  // Without a year: this year, or last year if that day has not come yet.
  const noYear = (m: number, d: number) => {
    const date = make(today.getUTCFullYear(), m, d);
    return date && date > dateOf(today) ? make(today.getUTCFullYear() - 1, m, d) : date;
  };
  let m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) { const d = make(+m[1], +m[2] - 1, +m[3]); if (d) return cut(m, d); }
  m = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (m) {
    const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : 0;
    const d = y ? make(y, +m[2] - 1, +m[1]) : noYear(+m[2] - 1, +m[1]);
    if (d) return cut(m, d);
  }
  for (let i = 0; i < 12; i++) {
    const name = `(?:${MONTHS[i]})[a-z]*`;
    m = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|hb)?\\s+${name}(?:\\s+(\\d{4}))?\\b`));
    const flipped = m ? null : t.match(new RegExp(`\\b${name}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b(?!\\s*(?:am|pm|:))`));
    const hit = m ?? flipped;
    if (hit) { const d = hit[2] ? make(+hit[2], i, +hit[1]) : noYear(i, +hit[1]); if (d) return cut(hit, d); }
  }
  const back = (hit: RegExpMatchArray, days: number) => cut(hit, dateOf(new Date(today.getTime() - days * DAY)));
  if ((m = t.match(/\b(?:day before yesterday|kelmarin|two days ago)\b/))) return back(m, 2);
  if ((m = t.match(/\b(\d{1,2})\s*(?:days?|hari)\s*(?:ago|lepas|lalu|yang lalu)\b/))) return back(m, +m[1]);
  if ((m = t.match(/\blast night\b|\bmalam tadi\b/))) return { date: dateOf(new Date(today.getTime() - DAY)), rest: t.replace(m[0], " malam ") };
  if ((m = t.match(/\b(?:yesterday|semalam)\b/))) return back(m, 1);
  if ((m = t.match(/\bthis (morning|afternoon|evening)\b/))) return { date: dateOf(today), rest: t.replace(m[0], ` ${m[1]} `) };
  if ((m = t.match(/\b(pagi|petang|tengah hari) (?:tadi|ini|ni)\b/))) return { date: dateOf(today), rest: t.replace(m[0], ` ${m[1]} `) };
  if ((m = t.match(/\b(?:earlier today|today|hari ini|hari ni|harini|tadi)\b/))) return back(m, 0);
  for (let i = 0; i < 7; i++) {
    m = t.match(new RegExp(`\\b(?:last |hari )?(?:${WEEKDAYS[i]})(?: lepas| lalu)?\\b`));
    if (m) return back(m, (today.getUTCDay() - i + 7) % 7 || (/last|lepas|lalu/.test(m[0]) ? 7 : 0));
  }
  return { rest: t };
}

function readTime(t: string): { time?: string; half?: string } {
  const evening = /\b(?:petang|malam|afternoon|evening|night)\b/.test(t), morning = /\b(?:pagi|morning)\b/.test(t);
  if (/\b(?:noon|midday|tengah hari)\b/.test(t) && !/\d/.test(t)) return { time: "12:00" };
  if (/\b(?:midnight|tengah malam)\b/.test(t) && !/\d/.test(t)) return { time: "00:00" };
  const m = t.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.?|p\.m\.?)?(?![\d/])/);
  if (!m) return {};
  let h = +m[1]; const min = m[2] ? +m[2] : 0;
  if (h > 23 || min > 59) return {};
  const mark = m[3]?.[0];
  if (mark === "p" || (!mark && evening && h >= 1 && h < 12)) h = h < 12 ? h + 12 : h;
  else if (mark === "a" || (!mark && morning)) h = h === 12 ? 0 : h;
  else if (/tengah hari/.test(t)) h = h < 11 ? h + 12 : h;
  // "3" or "3:30" alone could be morning or afternoon.
  else if (h >= 1 && h <= 12 && !/^0/.test(m[1])) return { half: `${h}:${pad(min)}` };
  return { time: `${pad(h)}:${pad(min)}` };
}

/** `date` is a day given in an earlier message, when only the time was missing. */
export function readWhen(message: string, now: number, date?: string): When {
  const t = message.toLowerCase().replace(/\s+/g, " ").trim();
  const at = (ms: number): When => ({ ok: true, date: dateOf(local(ms)), time: timeOf(local(ms)) });
  if (/\b(?:just now|right now|now|sekarang|baru tadi|baru je|baru sahaja)\b/.test(t) && !/\d/.test(t)) return at(now);
  let m = t.match(/\b(\d{1,3}|an?|half an|se)\s*(minutes?|mins?|minit|hours?|hrs?|jam)\s*(?:ago|lepas|lalu|yang lalu)\b/);
  if (m) {
    const n = m[1] === "half an" ? 0.5 : /^\d/.test(m[1]) ? +m[1] : 1;
    return at(now - n * (/^(?:h|j)/.test(m[2]) ? 36e5 : 6e4));
  }
  m = null;
  const d = readDate(t, now);
  const day = d.date ?? date;
  const { time, half } = readTime(d.rest);
  if (!day && !time && !half) return { ok: false, need: "unknown" };
  const on = day ?? dateOf(local(now));
  if (on > dateOf(local(now))) return { ok: false, need: "past" };
  if (half) return { ok: false, need: "half", date: on, hour: half };
  if (!time) return { ok: false, need: "time", date: on };
  if (new Date(`${on}T${time}:00+08:00`).getTime() > now + 6e4) return { ok: false, need: "past", date: day };
  return { ok: true, date: on, time };
}
