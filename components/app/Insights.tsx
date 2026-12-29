"use client";

// A small slideshow card: one page per slide, the one that needs action first.
// It moves on by itself every 7 seconds, stops while the pointer or keyboard
// focus is on it or after a slide is picked by hand, and never moves by itself
// when the person asks for reduced motion. Every page it shows is also in the
// menu, so nothing is reachable only from here.

import Link from "next/link";
import "./insights.css";
import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "@/components/app/hub/icons";

export type Slide = { key: string; icon: string; tint: string; label: string; big: string; text: string; href: string; cta: string; late?: boolean };

const EVERY = 7000;

export default function Insights({ slides, title = "Also for you" }: { slides: Slide[]; title?: string }) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);      // pointer or focus inside
  const [stopped, setStopped] = useState(false); // picked by hand, or the pause button
  const [still, setStill] = useState(false);     // prefers-reduced-motion
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const set = () => setStill(q.matches);
    set(); q.addEventListener("change", set);
    return () => q.removeEventListener("change", set);
  }, []);

  const moving = slides.length > 1 && !held && !stopped && !still;
  useEffect(() => {
    if (!moving) return;
    const t = window.setTimeout(() => setAt((i) => (i + 1) % slides.length), EVERY);
    return () => window.clearTimeout(t);
  }, [moving, at, slides.length]);

  if (!slides.length) return null;
  const s = slides[Math.min(at, slides.length - 1)];
  const pick = (i: number) => { setAt(i); setStopped(true); };

  return (
    <section ref={box} className="dash-panel ins" aria-roledescription="carousel" aria-label={title}
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setHeld(false); }}>
      <div className="ins-top">
        <span className="ins-tag"><Icon name="sparkle" />{title}</span>
        {slides.length > 1 && !still && (
          <button type="button" className="ins-pause" onClick={() => setStopped((v) => !v)} aria-label={stopped ? "Play the slides" : "Pause the slides"}>
            <Icon name={stopped ? "play" : "pause"} />
          </button>
        )}
      </div>
      <div className="ins-slide" key={s.key} role="group" aria-roledescription="slide" aria-label={`${at + 1} of ${slides.length}: ${s.label}`} aria-live={moving ? "off" : "polite"}>
        <span className={`ins-art v${at % 3}`} aria-hidden="true"><i><Icon name={s.icon as IconName} /></i></span>
        <span className="ins-page">{s.label}</span>
        <b className={`ins-big${s.late ? " late" : ""}${s.big.length > 6 ? " long" : ""}`}>{s.big}</b>
        <p>{s.text}</p>
        <Link href={s.href} className="ins-go">{s.cta}<Icon name="chev" /></Link>
      </div>
      {slides.length > 1 && (
        <div className="ins-bars">
          {slides.map((x, i) => (
            <button key={x.key} type="button" onClick={() => pick(i)} aria-label={`Show ${x.label}`} aria-current={i === at ? "true" : undefined}
              className={i === at ? (moving ? "on run" : "on") : undefined}><i /></button>
          ))}
        </div>
      )}
    </section>
  );
}
