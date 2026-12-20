"use client";

import { timeLeft } from "@/lib/incidents";
import { useRef } from "react";

export type Deadline = { type: string; due_at: string; status: string; provisional: boolean; met_at: string | null };

const when = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const H = 3.6e6;
// A half circle, centre (110, 112), radius 92. The mark sits at hour 48 (two thirds round).
const ARC = "M18 112 A92 92 0 0 1 202 112";
const MARK = { x1: 110 + 80 * 0.5, y1: 112 - 80 * 0.866, x2: 110 + 104 * 0.5, y2: 112 - 104 * 0.866 };

const KIND: Record<string, { title: string; who: string; rule: string }> = {
  commissioner_72h: { title: "Notify the Commissioner", who: "Compliance Officer drafts, Manager approves", rule: "Within 72 hours of becoming aware" },
  subjects_7d: { title: "Notify the people affected", who: "Only if significant harm is likely", rule: "Within 7 days after the Commissioner notice" },
  followup_30d: { title: "Send any further information", who: "Compliance Officer", rule: "Within 30 days after the Commissioner notice" },
};
const STATUS: Record<string, string> = { open: "Open", met: "Done", missed: "Missed", not_required: "Not needed" };

// The 72-hour clock as a half-circle gauge; click (or press Enter) to open
// every deadline for the incident on a timeline.
// `nowMs` comes from the server so the first paint on the browser matches the
// server's page exactly (a clock read in the browser differs by a second or two).
export default function ClockExplorer({ code, awareAt, deadlines, nowMs }: { code: string; awareAt: string; deadlines: Deadline[]; nowMs: number }) {
  const start = new Date(awareAt).getTime();
  const now = nowMs;
  const used = Math.max(0, Math.min(72, Math.floor((now - start) / H)));
  const due72 = deadlines.find((d) => d.type === "commissioner_72h")?.due_at;
  const clock = timeLeft(due72 ?? new Date(start + 72 * H).toISOString(), now);
  const remaining = clock.text;
  const dialog = useRef<HTMLDialogElement>(null);
  // Half-circle gauge: blue while there is time, coral in the last 24 hours and after.
  const pct = clock.overdue ? 100 : (used / 72) * 100;
  const state = clock.overdue ? "late" : used >= 48 ? "hot" : "";
  const lateH = Math.floor((now - new Date(due72 ?? start + 72 * H).getTime()) / H);
  const lateBig = lateH >= 24 ? Math.floor(lateH / 24) : lateH;
  const lateUnit = lateH >= 24 ? (lateH < 48 ? "day overdue" : "days overdue") : "hours overdue";

  const order = ["commissioner_72h", "subjects_7d", "followup_30d"];
  const list = [...deadlines].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

  return (
    <>
      <button
        type="button"
        className={`hub-gauge${state ? " " + state : ""}`}
        onClick={() => dialog.current?.showModal()}
        aria-label={`${code}: ${used >= 72 ? "72 of 72 hours used" : `${used} of 72 hours used`}, ${remaining}. Open all deadlines`}
      >
        <svg viewBox="0 0 220 124" aria-hidden="true">
          <defs>
            <linearGradient id="gauge-blue" x1="0" x2="1"><stop offset="0" stopColor="#8fb0ff" /><stop offset="1" stopColor="#3d6bff" /></linearGradient>
            <linearGradient id="gauge-hot" x1="0" x2="1"><stop offset="0" stopColor="#ffb08f" /><stop offset="1" stopColor="#ff6a45" /></linearGradient>
          </defs>
          <path className="track" d={ARC} pathLength={100} />
          <path className="fill" d={ARC} pathLength={100} strokeDasharray={`${pct} 100`} />
          {/* the last 24 hours, when the 24 h and 6 h warnings go out */}
          <line className="mark" x1={MARK.x1} y1={MARK.y1} x2={MARK.x2} y2={MARK.y2} />
        </svg>
        <span className="hub-gauge-c">
          {clock.overdue
            ? <><b>{lateBig}</b><small>{lateUnit}</small></>
            : <><b>{used}</b><small>of 72 hours used</small><em>{remaining}</em></>}
        </span>
        <span className="hub-gauge-ends"><span>Aware</span><span>72 h</span></span>
        <span className="hub-gauge-more">See all deadlines</span>
      </button>

      <dialog ref={dialog} className="hub-dialog" aria-labelledby="clock-title" onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="hub-dialog-head">
          <div>
            <h2 id="clock-title">{code}: every deadline</h2>
            <p>The clock started when the business became aware of the breach. Times are Malaysia time.</p>
          </div>
          <button type="button" className="hub-go" onClick={() => dialog.current?.close()} aria-label="Close">✕</button>
        </div>
        <ol className="hub-tl">
          <li data-state="done"><i /><div><b>Became aware</b><small>{when.format(new Date(start))}</small></div></li>
          <li data-state="now"><i /><div><b>Now</b><small>{when.format(new Date(now))}</small></div></li>
          {list.map((d) => {
            const k = KIND[d.type] ?? { title: d.type, who: "", rule: "" };
            const running = d.status === "open" && !d.provisional;
            const countdown = running ? timeLeft(d.due_at, now) : null;
            let label = STATUS[d.status] ?? d.status;
            if (countdown) label = countdown.text;
            else if (d.status === "open" && d.provisional) label = "Not started";
            const state = d.status === "met" ? "done" : (d.status === "missed" || countdown?.overdue) ? "late" : d.status === "not_required" ? "skip" : "next";
            return (
              <li key={d.type} data-state={state}>
                <i />
                <div>
                  <b>{k.title}</b>
                  <small>{d.provisional ? `${k.rule} (starts when the Commissioner notice is recorded as sent)` : `Due ${when.format(new Date(d.due_at))}`}</small>
                  <small>{k.who}</small>
                </div>
                <span className={`hub-status ${state === "done" ? "done" : state === "late" ? "late" : state === "skip" ? "next" : "prog"}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      </dialog>
    </>
  );
}
