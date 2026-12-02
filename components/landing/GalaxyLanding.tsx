"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

const FEATURES = [
  ["report", "Incident reports", "Record what happened."],
  ["tasks", "Response tasks", "Give every action an owner."],
  ["clock", "Deadline tracking", "Keep response dates in sight."],
  ["register", "Breach register", "Keep all incident records together."],
] as const;

function FeatureIcon({ name }: { name: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "report" && <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></>}
    {name === "tasks" && <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M8 3v3m8-3v3M7 13l3 3 7-7" /></>}
    {name === "clock" && <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>}
    {name === "register" && <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 4v16m4-11h3m-3 6h3" /></>}
  </svg>;
}

function DataMark() {
  return <span className="galaxy-mark" aria-hidden="true"><i /><i /><i /><b /><b /><b /><b /></span>;
}

function SpaceBackdrop() {
  return <div className="galaxy-space" aria-hidden="true" />;
}

function UnboxingScene() {
  return <>
    <div className="galaxy-orbit" />
    <div className="galaxy-box-position" aria-hidden="true">
      <div className="galaxy-box">
        {["back", "left", "right", "bottom", "front"].map(face => <div key={face} className={`galaxy-box-face ${face}`} />)}
        <div className="galaxy-lid-hinge"><div className="galaxy-box-face lid" /></div>
        <div className="galaxy-box-core" />
      </div>
    </div>
    <div className="galaxy-particles">
      {Array.from({ length: 32 }, (_, index) => <i key={index} style={{
        "--x": `${Math.cos(index * 2.4) * (100 + index * 4)}px`,
        "--y": `${-120 - (index % 8) * 28}px`,
        "--delay": `${.7 + (index % 7) * .075}s`,
        "--size": `${2 + index % 3}px`,
      } as CSSProperties} />)}
    </div>
    <div className="galaxy-file file-one"><span /><span /><span /></div>
    <div className="galaxy-file file-two"><span /><span /><span /></div>
    <div className="galaxy-record-position">
      <article className="galaxy-record" aria-label="Example incident response">
        <div className="galaxy-record-top"><span>EXAMPLE INCIDENT</span><span className="galaxy-status">In response</span></div>
        <div className="galaxy-record-heading"><span className="galaxy-document"><FeatureIcon name="report" /></span><div><small>One shared record</small><h2>Incident response</h2></div></div>
        <ul>
          <li><span className="galaxy-check" aria-hidden="true">✓</span><div><strong>Incident reported</strong><small>The details are in one place</small></div></li>
          <li><span className="galaxy-check" aria-hidden="true">✓</span><div><strong>Officer assigned</strong><small>Every action has an owner</small></div></li>
          <li><span className="galaxy-check" aria-hidden="true">✓</span><div><strong>Deadline tracked</strong><small>The next step stays visible</small></div></li>
        </ul>
        <p>Illustrative record · Demo data</p>
      </article>
    </div>

  </>;
}

export default function GalaxyLanding() {
  const stage = useRef<HTMLElement>(null);
  const [enhanced, setEnhanced] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setReduced(preference.matches); setEnhanced(true); };
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    // Pause the opening and idle motion on the same timeline, including offscreen.
    let inView = true;
    const sync = () => root.getAnimations({ subtree: true }).forEach(animation => {
      if (animation.playState === "finished") return;
      if (paused || document.hidden || !inView) animation.pause();
      else if (animation.playState === "paused") animation.play();
    });
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    observer.observe(root);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", sync); };
  }, [paused, enhanced, reduced]);

  function replay() {
    stage.current?.getAnimations({ subtree: true }).forEach(animation => { animation.currentTime = 0; animation.play(); });
    setPaused(false);
  }

  return <div className="galaxy-landing" id="top">
    <SpaceBackdrop />
    <a className="galaxy-skip" href="#main">Skip to content</a>
    <header className="galaxy-header galaxy-wrap">
      <Link href="/" className="galaxy-brand" aria-label="Data Breach System home"><DataMark /><span>Data Breach System</span></Link>
      <nav className="galaxy-nav" aria-label="Main navigation"><a href="#main" aria-current="page">Overview</a><a href="#features">Features</a></nav>
      <Link href="/sign-in" className="galaxy-outline">Sign in</Link>
    </header>
    <main id="main">
      <section className="galaxy-hero galaxy-wrap" ref={stage} data-motion={enhanced && !reduced ? "on" : "off"} aria-labelledby="galaxy-title">
        <div className="galaxy-intro">
          <p className="galaxy-eyebrow">Your breach response workspace</p>
          <h1 id="galaxy-title"><span>Report.</span>{" "}<span className="galaxy-title-accent">Respond.</span>{" "}<span className="galaxy-title-end">Stay on track.</span></h1>
          <p className="galaxy-intro-copy">Record a data breach, coordinate your team and keep response deadlines in sight.</p>
          <Link className="galaxy-primary" href="/sign-in">Open workspace</Link>
          <p className="galaxy-signin-note">Sign in to access your team's workspace.</p>
        </div>
        <div className="galaxy-stage">
          <UnboxingScene />
          <div className="galaxy-controls">{enhanced && !reduced && <><button type="button" onClick={replay} aria-label="Replay the opening animation">Replay</button><button type="button" aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? "Resume" : "Pause"}</button></>}{reduced && <span>Reduced motion on</span>}</div>
        </div>
        <aside className="galaxy-features" id="features" aria-labelledby="features-title">
          <h2 id="features-title">A clearer response, together.</h2>
          <div className="galaxy-feature-grid">
            {FEATURES.map(([icon, title, description]) => <article className="galaxy-feature" key={icon}>
              <span className={`galaxy-feature-icon ${icon}`}><FeatureIcon name={icon} /></span>
              <h3>{title}</h3><p>{description}</p>
            </article>)}
          </div>
        </aside>

      </section>
    </main>
    <div className="galaxy-image-info">
      <button type="button" className="galaxy-image-info-toggle" popoverTarget="galaxy-image-credit" aria-label="Background image information" title="Background image information">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v.2" /></svg>
      </button>
      <aside id="galaxy-image-credit" className="galaxy-image-credit" popover="auto" aria-labelledby="galaxy-credit-title">
        <button type="button" className="galaxy-credit-close" popoverTarget="galaxy-image-credit" popoverTargetAction="hide" aria-label="Close image information">×</button>
        <h2 id="galaxy-credit-title">Background image</h2>
        <a href="https://eso.org/public/images/eso1105a/" target="_blank" rel="noreferrer">ESO/Igor Chekalin</a>
        <p>Used under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Cropped and colour adjusted.</p>
      </aside>
    </div>
  </div>;
}
