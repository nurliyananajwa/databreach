import { ringOf, timeLeft } from "@/lib/incidents";
import type { RingTone } from "./ClockRing";

// The numbers on the clock of each time limit: a third, two thirds, the end.
const MARKS: Record<string, string[]> = { commissioner_72h: ["24", "48", "72 h"], subjects_7d: ["", "", "7 days"], followup_30d: ["10", "20", "30 days"] };
type Limit = { type: string; due_at: string; status: string; provisional: boolean };
const DAY = 864e5;

/** The open deadline that matters now: the Commissioner's first (the legal
 *  hard limit), else the one due first. Provisional ones have not started. */
export function mainDeadline<T extends Limit>(ds: T[]): T | undefined {
  const on = ds.filter((d) => d.status === "open" && !d.provisional).sort((a, b) => a.due_at.localeCompare(b.due_at));
  return on.find((d) => d.type === "commissioner_72h") ?? on[0];
}

export type DialFace = { tone: RingTone; share: number; big: string; unit: string; marks: string[]; text: string };
/** What the glass clock shows for a running deadline. Home and the incident
 *  page both use this, so they always agree. */
export function dialOf(d: Pick<Limit, "type" | "due_at">, now: number): DialFace {
  const t = timeLeft(d.due_at, now), ms = new Date(d.due_at).getTime() - now;
  const [n, unit] = t.text.replace("under 1 h", "<1 h").split(" ");
  return {
    tone: t.overdue ? "late" : ms < DAY ? "warn" : "run", share: ringOf(d, now).share, marks: MARKS[d.type] ?? [], text: t.text,
    big: n, unit: `${unit === "days" ? "days" : n === "1" || n === "<1" ? "hour" : "hours"} ${t.overdue ? "overdue" : "left"}`,
  };
}
