"use client";

// The top of Home for the Compliance Officer and the Manager: the big strip
// with one breach (what to do, by when, the glass clock), and the open
// breaches under it, most urgent first. Picking a row shows that breach in
// the strip; the strip's button opens it. The most urgent one is shown first.

import Link from "next/link";
import { useState } from "react";
import Dial from "@/components/app/hub/Dial";
import Icon from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";
import type { RingTone } from "@/components/app/hub/ClockRing";

export type Breach = {
  id: string; code: string; title: string; tone: RingTone; share: number;
  /** the strip: what it is waiting for, and by when */
  note?: string; duty: string; due: string; step: number; cta: { href: string; label: string };
  /** the clock */
  big: string; unit: string; marks: string[]; time: string;
  /** the row */
  where: string; date: string;
};

/** A small time ring: the arc is the share of the time limit used. */
function RowRing({ share, tone }: { share: number; tone: RingTone }) {
  const f = tone === "late" || tone === "done" ? 1 : tone === "idle" ? 0 : Math.max(0.04, Math.min(1, share));
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="10.5" fill="none" stroke="#46649629" strokeWidth="4.5" />
      {f > 0 && <circle className="ar" cx="14" cy="14" r="10.5" fill="none" stroke="var(--t)" strokeWidth="4.5" strokeLinecap="round" pathLength="100" strokeDasharray={`${f * 100} 200`} transform="rotate(-90 14 14)" />}
    </svg>
  );
}

export default function HomeBoard({ breaches, total, steps, side }: { breaches: Breach[]; total: number; steps: string[]; side: React.ReactNode }) {
  const [picked, setPicked] = useState(breaches[0]?.id);
  const b = breaches.find((x) => x.id === picked) ?? breaches[0]; // the picked one may have been closed since
  return (
    <>
      <section className={`hero fp-next ${b?.tone ?? "idle"}`} aria-labelledby="nx-h" data-tour="clock">
        <div className="hue" aria-hidden="true" />
        {b ? <>
          <div className="tx fp-what" aria-live="polite">
            <h2 id="nx-h" className="fp-k">What to do next <small>· {b.code}{b.note ? ` · ${b.note}` : ""}</small></h2>
            <p className="hero-t">{b.title}</p>
            <p className="fp-due">{b.duty} {b.due && <b>{b.due}</b>}</p>
            <ol className="steps fp-steps" aria-label="The four steps">
              {steps.map((x, k) => <li key={x} className={k < b.step ? "done" : k === b.step ? "now" : undefined}>{x}<span className="sr-only">{k < b.step ? ", done" : k === b.step ? ", current step" : ""}</span></li>)}
            </ol>
            <Link href={b.cta.href} className="dash-cta" data-tour="progress">{b.cta.label}<Icon name="chev" /><Pending /></Link>
          </div>
          <Dial tone={b.tone} share={b.share} big={b.big} unit={b.unit} marks={b.marks} label={`${b.code}: ${b.time}`} />
        </> : <>
          <div className="tx fp-what">
            <h2 id="nx-h" className="fp-k">What to do next</h2>
            <p className="hero-t">Nothing needs you right now.</p>
            <p className="fp-due">If something goes wrong with personal data, report it straight away. Tell the Commissioner within 72 hours of finding out, and the people affected within 7 days after that if they could be harmed.</p>
            <Link href="/report" className="dash-cta">Report a breach<Icon name="chev" /><Pending /></Link>
          </div>
          <Dial tone="idle" big="72" unit="hours to act" marks={["24", "48", "72 h"]} label="72 hours to tell the Commissioner" />
        </>}
      </section>

      <div className="fp-two">
        <section className="dash-panel fp-list" aria-labelledby="ls-h">
          <h2 id="ls-h">Open breaches, most urgent first</h2>
          {breaches.length ? (
            <ul>
              {breaches.map((x) => (
                <li key={x.id}>
                  <button type="button" className={`hc-row ${x.tone}`} aria-pressed={x.id === b?.id} onClick={() => setPicked(x.id)}>
                    <RowRing share={x.share} tone={x.tone} />
                    <span className="t">{x.title}</span><span className="s">{x.where}</span><span className="d">{x.date}</span><em>{x.time}</em>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="fp-none">No open breaches. Nothing is waiting.</p>}
          {total > breaches.length && <Link href="/incidents" className="lh-link fp-more">and {total - breaches.length} more open<Icon name="chev" /><Pending /></Link>}
        </section>
        {side}
      </div>
    </>
  );
}
