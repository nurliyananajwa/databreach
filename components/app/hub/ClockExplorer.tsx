"use client";

import { timeLeft } from "@/lib/incidents";
import { useRef, useState } from "react";

export type Deadline = { type: string; due_at: string; status: string; provisional: boolean; met_at: string | null };

const when = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const H = 3.6e6;

const KIND: Record<string, { title: string; who: string; rule: string }> = {
  commissioner_72h: { title: "Notify the Commissioner", who: "Compliance Officer drafts, Manager approves", rule: "Within 72 hours of becoming aware" },
  subjects_7d: { title: "Notify the people affected", who: "Only if significant harm is likely", rule: "Within 7 days after the Commissioner notice" },
  followup_30d: { title: "Send any further information", who: "Compliance Officer", rule: "Within 30 days after the Commissioner notice" },
};
const STATUS: Record<string, string> = { open: "Open", met: "Done", missed: "Missed", not_required: "Not needed" };

// The 72-hour bar you can explore: hover a bar to see that hour's time;
// click (or press Enter) to open every deadline for the incident on a timeline.
// `nowMs` comes from the server so the first paint on the browser matches the
// server's page exactly (a clock read in the browser differs by a second or two).
export default function ClockExplorer({ code, awareAt, deadlines, nowMs }: { code: string; awareAt: string; deadlines: Deadline[]; nowMs: number }) {
  const start = new Date(awareAt).getTime();
  const now = nowMs;
  const used = Math.max(0, Math.min(72, Math.floor((now - start) / H)));
  const due72 = deadlines.find((d) => d.type === "commissioner_72h")?.due_at;
  const clock = timeLeft(due72 ?? new Date(start + 72 * H).toISOString(), now);
  const remaining = clock.text;
  const [hover, setHover] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const order = ["commissioner_72h", "subjects_7d", "followup_30d"];
  const list = [...deadlines].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

  return (
    <>
      <button
        type="button"
        className="hub-clockbar"
        onClick={() => dialog.current?.showModal()}
        onPointerOver={(e) => {
          const i = (e.target as HTMLElement).dataset.i;
          if (i !== undefined) setHover(Number(i));
        }}
        onPointerLeave={() => setHover(null)}
        aria-label={`${code}: ${remaining}. Open all deadlines`}
      >
        <span className="hub-legend"><span className={clock.overdue ? "warn" : undefined}>{remaining}</span><span>See all deadlines</span></span>
        <span className="hub-bars">
          {Array.from({ length: 72 }, (_, i) => (
            <i key={i} data-i={i} className={i < used ? (i >= 48 ? "hot" : "on") : ""} data-hover={hover === i || undefined} style={{ animationDelay: `${0.15 + i * 0.012}s` }} />
          ))}
        </span>
        {hover !== null && (
          <span className="hub-tip" style={{ left: `${Math.min(80, Math.max(20, (((hover % 24) + 0.5) / 24) * 100))}%` }} aria-hidden="true">
            <b>Hour {hover + 1}</b> {when.format(new Date(start + hover * H))}
            {hover === used && " · now"}
          </span>
        )}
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
