"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

const LABELS = [
  ["reporting", "Incident reporting", "Capture what happened"],
  ["tasks", "Response tasks", "Give every action an owner"],
  ["deadlines", "Notification deadlines", "Keep the next step in sight"],
] as const;

function DataMark() {
  return <span className="galaxy-mark" aria-hidden="true"><i /><i /><i /><b /><b /><b /><b /></span>;
}

function SpaceBackdrop() {
  return <div className="galaxy-space" aria-hidden="true">
    <div className="galaxy-nebula" />
    <div className="galaxy-planet" />
    {Array.from({ length: 85 }, (_, index) => <i key={index} className="galaxy-star" style={{
      left: `${(index * 61.8034) % 100}%`,
      top: `${(index * 37.719) % 100}%`,
      "--star-size": `${index % 13 === 0 ? 2.4 : 1}px`,
      opacity: .15 + (index % 6) * .09,
    } as CSSProperties} />)}
  </div>;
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
      <article className="galaxy-record" aria-label="Illustrative incident record">
        <div className="galaxy-record-top"><span>INCIDENT / DEMO-001</span><span className="galaxy-status">In response</span></div>
        <div className="galaxy-record-heading"><span className="galaxy-document" aria-hidden="true">≡</span><div><small>Incident record</small><h2>A response, in order.</h2></div></div>
        <ul>{["Incident reported", "Officer assigned", "Deadline tracked"].map(label => <li key={label}><span aria-hidden="true">✓</span>{label}<i aria-hidden="true" /></li>)}</ul>
        <p>Illustrative incident record</p>
      </article>
    </div>
    {LABELS.map(([position, title, description]) => <div key={position} className={`galaxy-label ${position}`}><span className="galaxy-label-dot" /><div><strong>{title}</strong><span>{description}</span></div></div>)}
  </>;
}

export default function GalaxyLanding() {
  const stage = useRef<HTMLDivElement>(null);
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
      <Link href="/sign-in" className="galaxy-outline">Sign in <span aria-hidden="true">↗</span></Link>
    </header>
    <main id="main">
      <section className="galaxy-hero galaxy-wrap" aria-labelledby="galaxy-title">
        <div className="galaxy-intro"><div><p className="galaxy-eyebrow">A workspace for breach response</p><h1 id="galaxy-title">A data breach.<br /><span>A clear next step.</span></h1></div><div className="galaxy-intro-copy"><p>Record incidents, coordinate your team and track notification deadlines.</p><Link className="galaxy-primary" href="/sign-in">Open your workspace <span aria-hidden="true">↗</span></Link></div></div>
        <div className="galaxy-stage" ref={stage} data-motion={enhanced && !reduced ? "on" : "off"}>
          <UnboxingScene />
        </div>
        <div className="galaxy-hero-bottom"><a href="#about">Explore the system <span aria-hidden="true">↓</span></a><div className="galaxy-controls">{enhanced && !reduced && <><button type="button" onClick={replay}>↻ Replay</button><button type="button" aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? "▷ Resume" : "Ⅱ Pause"}</button></>}{reduced && <span>Reduced motion on</span>}</div></div>
      </section>
      <section id="about" className="galaxy-about galaxy-wrap" aria-labelledby="galaxy-about-title"><h2 id="galaxy-about-title">From the first report.<br />To the final record.</h2><div><p>Keep incident details, response tasks and decisions in one workspace. So your team can focus on what happens next.</p><Link href="/sign-in">Go to sign in <span aria-hidden="true">↗</span></Link></div></section>
    </main>
    <footer className="galaxy-footer galaxy-wrap"><div><strong>Data Breach System</strong><p>An IMS568 final-year assignment project. Illustrative data only. This system does not provide legal advice or send notifications.</p></div><a href="#top">Back to top ↑</a></footer>
  </div>;
}
