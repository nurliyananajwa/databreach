"use client";

import Link from "next/link";
import "@fontsource-variable/inter-tight";
import "@fontsource/instrument-serif/400-italic.css";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

const WEEKLY_REPORTS: readonly number[] = [1, 0, 1, 2, 0, 1, 0];
const OPEN_INCIDENTS = 3;
const TRACKED_INCIDENTS = 12;
const COMPLETED_TASKS = 7;
const TOTAL_TASKS = 10;

// Counts up from zero once, when the preview flies in during the opening.
function CountUp({ to, delay, enabled }: { to: number; delay: number; enabled: boolean }) {
  const [value, setValue] = useState(to);
  useEffect(() => {
    if (!enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const begin = performance.now() + delay;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / 1100));
      setValue(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    setValue(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, delay, enabled]);
  return <>{value}</>;
}

function ResponsePreview({ countUp }: { countUp: boolean }) {
  const reportTotal = WEEKLY_REPORTS.reduce((sum, value) => sum + value, 0);
  const maxReports = Math.max(...WEEKLY_REPORTS);

  return <aside className="galaxy-features" aria-labelledby="features-title">
    <div className="galaxy-preview-heading" {...fly(2.1)}>
      <h2 id="features-title">What your dashboard looks like</h2>
      <span>Sample data</span>
    </div>
    <div className="galaxy-feature-grid">
      <article className="galaxy-feature galaxy-feature-activity" {...fly(2.15)}>
        <h3><FeatureIcon name="report" /> Incident reports</h3>
        <div className="galaxy-metric"><strong><CountUp to={reportTotal} delay={2300} enabled={countUp} /></strong><span>this week</span></div>
        <div className="galaxy-chart-bars" role="img" aria-label={`Reports from Monday to Sunday: ${WEEKLY_REPORTS.join(", ")}`}>
          {WEEKLY_REPORTS.map((value, index) => <span key={index} style={{ "--bar-height": `${value / maxReports * 100}%` } as CSSProperties} />)}
        </div>
        <div className="galaxy-chart-axis" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div>
      </article>
      <article className="galaxy-feature galaxy-feature-tasks" {...fly(2.22)}>
        <h3><FeatureIcon name="tasks" /> Response tasks</h3>
        <div className="galaxy-metric"><strong><CountUp to={COMPLETED_TASKS} delay={2400} enabled={countUp} />/{TOTAL_TASKS}</strong><span>complete</span></div>
        <div className="galaxy-chart-segments" aria-hidden="true">
          {Array.from({ length: TOTAL_TASKS }, (_, index) => <span key={index} data-complete={index < COMPLETED_TASKS} />)}
        </div>
      </article>
      <article className="galaxy-feature galaxy-feature-deadline" {...fly(2.29)}>
        <h3><FeatureIcon name="clock" /> Next deadline</h3>
        <div className="galaxy-metric"><strong><CountUp to={18} delay={2450} enabled={countUp} />h</strong><span>left</span></div>
        <p>Notify the Commissioner</p>
      </article>
      <article className="galaxy-feature galaxy-feature-register" {...fly(2.36)}>
        <h3><FeatureIcon name="register" /> Breach register</h3>
        <div className="galaxy-metric">
          <span className="galaxy-chart-ring" aria-hidden="true" style={{ "--ring-progress": `${OPEN_INCIDENTS / TRACKED_INCIDENTS * 100}%` } as CSSProperties} />
          <div><strong><CountUp to={OPEN_INCIDENTS} delay={2500} enabled={countUp} /></strong><span> open of {TRACKED_INCIDENTS} tracked</span></div>
        </div>
      </article>
    </div>
  </aside>;
}

// Splits a heading into words so each can rise in on its own when the section appears.
// Words listed in `serif` are set in the italic serif, the way the hero sets "Respond.".
function Words({ text, serif = [] }: { text: string; serif?: readonly number[] }) {
  return <>{text.split(" ").map((word, index, all) => <span key={index}><span className={serif.includes(index) ? "galaxy-word galaxy-serif" : "galaxy-word"} style={{ "--w": index } as CSSProperties}>{word}</span>{index < all.length - 1 ? " " : ""}</span>)}</>;
}

// Marks a section as shown when it reaches the lower third of the screen, and resets it
// once it has gone off the bottom again (the reader scrolled back up), so it replays.
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const show = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setShown(true); }, { rootMargin: "0px 0px -28% 0px" });
    const reset = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting && entry.boundingClientRect.top > 0) setShown(false); });
    show.observe(node); reset.observe(node);
    return () => { show.disconnect(); reset.disconnect(); };
  }, []);
  return [ref, shown ? "" : undefined] as const;
}

const STEPS = [
  { title: "Reported", note: "The clock starts", angle: 0, side: "top", icon: "alert", feature: "Report in 4 steps",
    text: "Any staff member reports a breach in a few minutes, from any device. The 72-hour clock starts from the time they became aware." },
  { title: "Assessed", note: "Data and harm reviewed", angle: 55, side: "right", icon: "database", feature: "Data inventory and assessment",
    text: "The Compliance Officer picks the affected data sets from the inventory, so the fields involved are known, and records whether significant harm is likely." },
  { title: "Commissioner notified", note: "Within 72 hours", angle: 125, side: "right", urgent: true, icon: "clock", feature: "72-hour clock",
    text: "Counts down from the time on the report, with alerts before it runs out. The officer records when the Commissioner was told." },
  { title: "Individuals notified", note: "Within 7 days, if harm is likely", angle: 215, side: "bottom", icon: "users", feature: "7-day clock",
    text: "If harm is likely, a second clock starts once the Commissioner is told: the people affected must hear within 7 days. The system tracks it the same way." },
  { title: "Closed", note: "Kept in the register", angle: 300, side: "left", icon: "register", feature: "Breach register",
    text: "The incident is closed but never deleted. Every step and every change stays in the register, so you can show what was done." },
] as const;

const RING = { cx: 300, cy: 220, rx: 190, ry: 135 };
function ringPoint(angle: number) {
  const radians = angle * Math.PI / 180;
  return { x: Math.round((RING.cx + RING.rx * Math.sin(radians)) * 10) / 10, y: Math.round((RING.cy - RING.ry * Math.cos(radians)) * 10) / 10 };
}
function arcTo(angle: number) {
  const start = ringPoint(0), end = ringPoint(angle);
  return `M ${start.x} ${start.y} A ${RING.rx} ${RING.ry} 0 ${angle > 180 ? 1 : 0} 1 ${end.x} ${end.y}`;
}
const ARC = arcTo(125);

// The Features section is drawn as the 72-hour orbit. The five steps on the ring are
// the control: picking one sends the dot round the ring to it and explains, in the
// panel, what the system does at that step. While nobody has picked a step, it walks
// through them on its own whenever the section is on screen.
function FeaturesSection() {
  const [section, shown] = useReveal<HTMLElement>();
  const [active, setActive] = useState(0);
  const [touched, setTouched] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!shown || touched || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActive(index => (index + 1) % STEPS.length), 4200);
    return () => window.clearInterval(timer);
  }, [shown, touched]);

  function pick(index: number) { setTouched(true); setActive(index); }
  function onKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + STEPS.length) % STEPS.length;
    pick(next);
    tabs.current[next]?.focus();
  }

  const step = STEPS[active];
  return <section className="galaxy-wrap galaxy-more galaxy-clock" id="features" ref={section} data-shown={shown} aria-labelledby="more-title">
    <div className="galaxy-clock-text">
      <p className="galaxy-more-kicker" data-reveal="">Features</p>
      <h2 id="more-title" data-reveal=""><Words text="Built around the 72-hour rule" serif={[3]} /></h2>
      <p className="galaxy-more-lead" data-reveal="">Under Malaysia's PDPA, a breach that may cause significant harm must be reported to the Personal Data Protection Commissioner within 72 hours. Pick a step to see how the system helps.</p>
      <div className="galaxy-step-wrap" data-reveal="">
        <div className="galaxy-more-card galaxy-step-panel" style={{ "--i": 0 } as CSSProperties} data-urgent={"urgent" in step ? "" : undefined}>
          <div className="galaxy-step-tabs" role="tablist" aria-label="Response steps">
            {STEPS.map((item, index) => <button key={item.title} type="button" role="tab" id={`step-tab-${index}`} aria-controls="step-panel"
              aria-selected={active === index} aria-label={`Step ${index + 1}: ${item.title}`} tabIndex={active === index ? 0 : -1}
              ref={node => { tabs.current[index] = node; }} data-urgent={"urgent" in item ? "" : undefined}
              onClick={() => pick(index)} onKeyDown={event => onKey(event, index)}>{index + 1}</button>)}
          </div>
          <div id="step-panel" role="tabpanel" aria-labelledby={`step-tab-${active}`} className="galaxy-step-body" key={active}>
            <p className="galaxy-step-meta">Step {active + 1} of {STEPS.length}{"urgent" in step || active === 3 ? <span className="galaxy-step-due">{step.note}</span> : null}</p>
            <h3>{step.title}</h3>
            <div className="galaxy-step-feature">
              <span className="galaxy-more-icon"><FeatureIcon name={step.icon} /></span>
              <div><strong>{step.feature}</strong><p>{step.text}</p></div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <figure className="galaxy-clock-figure" aria-labelledby="clock-caption">
      <figcaption id="clock-caption" className="galaxy-clock-caption">How a breach moves through the system</figcaption>
      <div className="galaxy-clock-stage">
        <svg viewBox="0 0 600 440" className="galaxy-clock-ring" aria-hidden="true" focusable="false">
          <ellipse cx={RING.cx} cy={RING.cy} rx={RING.rx + 26} ry={RING.ry + 18} fill="none" stroke="#c6d3ff" strokeOpacity=".1" />
          <ellipse cx={RING.cx} cy={RING.cy} rx={RING.rx} ry={RING.ry} fill="none" stroke="#c6d3ff" strokeOpacity=".35" />
          <path className="galaxy-clock-arc-glow" d={ARC} pathLength={1} fill="none" stroke="#ff8f73" strokeOpacity=".35" strokeWidth="10" strokeLinecap="round" />
          <path className="galaxy-clock-arc" d={ARC} pathLength={1} fill="none" stroke="#ff9f87" strokeWidth="3" strokeLinecap="round" />
          {/* The dot runs from step 1 to the chosen step. It is a zero-length dash on that path, so it never leaves the ring. */}
          {active > 0 && <g key={active}>
            <path className="galaxy-clock-runner galaxy-clock-runner-glow" d={arcTo(STEPS[active].angle)} pathLength={1} fill="none" stroke="#c9d6ff" strokeOpacity=".35" strokeWidth="26" strokeLinecap="round" strokeDasharray="0 2" />
            <path className="galaxy-clock-runner" d={arcTo(STEPS[active].angle)} pathLength={1} fill="none" stroke="#fff" strokeWidth="12" strokeLinecap="round" strokeDasharray="0 2" />
          </g>}
          {STEPS.map((item, index) => {
            const point = ringPoint(item.angle);
            return <g key={item.title} className="galaxy-clock-marker" data-urgent={"urgent" in item ? "" : undefined} data-on={active === index ? "" : undefined}
              style={{ "--i": index, transformOrigin: `${point.x}px ${point.y}px` } as CSSProperties} onClick={() => pick(index)}>
              <circle cx={point.x} cy={point.y} r="15" />
              <text x={point.x} y={point.y} dy=".36em" textAnchor="middle">{index + 1}</text>
            </g>;
          })}
        </svg>
        <div className="galaxy-clock-centre">
          <strong>72h</strong>
          <span>to notify the Commissioner</span>
        </div>
        <ol className="galaxy-clock-steps">
          {STEPS.map((item, index) => {
            const point = ringPoint(item.angle);
            return <li key={item.title} data-side={item.side} data-urgent={"urgent" in item ? "" : undefined} data-on={active === index ? "" : undefined}
              style={{ "--x": `${(point.x / 6).toFixed(2)}%`, "--y": `${(point.y / 4.4).toFixed(2)}%`, "--i": index } as CSSProperties} onClick={() => pick(index)}>
              <span className="galaxy-clock-num" aria-hidden="true">{index + 1}</span>
              <div><strong>{item.title}</strong><small>{item.note}</small></div>
            </li>;
          })}
        </ol>
      </div>
    </figure>

    <p className="galaxy-more-note">The system tracks deadlines and keeps the record. Decisions about notifying stay with your compliance officer.</p>
  </section>;
}

const ROLES = [
  { icon: "user", name: "Staff", job: "Spots the problem", points: ["Sees only the reports they made", "Gets an update at each stage until it is closed"] },
  { icon: "shield", name: "Compliance Officer", job: "Runs the response", points: ["Sees every incident and the full data inventory", "Gets alerts before a deadline is missed"] },
  { icon: "users", name: "Manager", job: "Oversees and approves", points: ["Sees everything, including the audit log", "Invites people and decides what they can do"] },
] as const;

// What each role sees of the same sample incident. Purely illustrative.
function RoleView({ role }: { role: number }) {
  if (role === 0) return <>
    <div className="galaxy-view-top"><span>My reports</span><span className="galaxy-view-chip">Being handled</span></div>
    <h3>Payroll file sent to the wrong person</h3>
    <p className="galaxy-view-sub">INC-005, reported by you today at 9:12</p>
    <div className="galaxy-view-stages" aria-hidden="true"><i data-done="" /><i data-done="" /><i /><i /></div>
    <div className="galaxy-view-stage-names"><span>Sent</span><span>Reviewed</span><span>Acted on</span><span>Closed</span></div>
    <p className="galaxy-view-foot">You will see an update here when it moves on.</p>
  </>;
  if (role === 1) return <>
    <div className="galaxy-view-top"><span>Incident INC-005</span><span className="galaxy-view-chip urgent">52 h left</span></div>
    <h3>Payroll file sent to the wrong person</h3>
    <p className="galaxy-view-sub">Fields affected</p>
    <div className="galaxy-view-tags"><span>Full name</span><span>IC number</span><span>Salary</span><span>Bank account</span></div>
    <div className="galaxy-view-row"><span>Likely to cause significant harm?</span><strong>Yes</strong></div>
    <div className="galaxy-view-row"><span>People affected</span><strong>148</strong></div>
    <span className="galaxy-view-button">Send for approval</span>
  </>;
  return <>
    <div className="galaxy-view-top"><span>Approvals</span><span className="galaxy-view-chip urgent">Needs you</span></div>
    <h3>Notify the Commissioner about INC-005</h3>
    <p className="galaxy-view-sub">Prepared by Farid, Compliance Officer, 2 hours ago</p>
    <div className="galaxy-view-row"><span>Deadline</span><strong>Thu, 9:12</strong></div>
    <div className="galaxy-view-row"><span>Audit log</span><strong>14 entries</strong></div>
    <div className="galaxy-view-buttons"><span className="galaxy-view-button">Approve</span><span className="galaxy-view-button ghost">Send back</span></div>
  </>;
}

function RolesSection() {
  const [section, shown] = useReveal<HTMLElement>();
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + ROLES.length) % ROLES.length;
    setActive(next);
    tabs.current[next]?.focus();
  }

  return <section className="galaxy-wrap galaxy-more galaxy-roles" id="roles" ref={section} data-shown={shown} aria-labelledby="roles-title">
    <div className="galaxy-roles-text">
      <p className="galaxy-more-kicker" data-reveal="">Who uses it</p>
      <h2 id="roles-title" data-reveal=""><Words text="One record, three roles" serif={[2, 3]} /></h2>
      <p className="galaxy-more-lead" data-reveal="">Everyone works on the same incident, but each person only sees what their job needs. Pick a role to see its view.</p>
      <div className="galaxy-role-tabs" data-reveal="" role="tablist" aria-label="Roles" aria-orientation="vertical">
        {ROLES.map((role, index) => <button key={role.name} type="button" role="tab" id={`role-tab-${index}`} aria-controls="role-panel"
          aria-selected={active === index} tabIndex={active === index ? 0 : -1} ref={node => { tabs.current[index] = node; }}
          className="galaxy-role-tab" onClick={() => setActive(index)} onKeyDown={event => onKey(event, index)}>
          <span className="galaxy-more-icon"><FeatureIcon name={role.icon} /></span>
          <span className="galaxy-role-tab-text"><strong>{role.name}</strong><small>{role.job}</small></span>
        </button>)}
      </div>
      <p className="galaxy-role-points-title">What {ROLES[active].name === "Staff" ? "staff see" : `the ${ROLES[active].name.toLowerCase()} sees`}</p>
      <ul className="galaxy-role-points" key={active}>
        {ROLES[active].points.map(point => <li key={point}>{point}</li>)}
      </ul>
    </div>
    <div className="galaxy-layers" id="role-panel" role="tabpanel" aria-labelledby={`role-tab-${active}`}>
      {ROLES.map((role, index) => {
        const depth = (index - active + ROLES.length) % ROLES.length;
        return <div key={role.name} className="galaxy-layer" data-depth={depth} aria-hidden={depth !== 0} style={{ "--d": depth } as CSSProperties}>
          <div className="galaxy-layer-label">{role.name} view</div>
          <RoleView role={index} />
        </div>;
      })}
    </div>
  </section>;
}

function DataSection() {
  const [section, shown] = useReveal<HTMLElement>();
  return <section className="galaxy-wrap galaxy-more galaxy-data" id="privacy" ref={section} data-shown={shown} aria-labelledby="data-title">
    <div className="galaxy-data-intro">
      <p className="galaxy-more-kicker" data-reveal="">Your data stays out</p>
      <h2 id="data-title" data-reveal=""><Words text="We record the breach, not the data" serif={[4, 5, 6]} /></h2>
      <p className="galaxy-more-lead" data-reveal="">A breach tool should not become a second copy of the data that leaked. The system keeps the names of the fields involved and nothing more.</p>
      <div className="galaxy-data-cols" data-reveal="">
        <div className="galaxy-more-card galaxy-data-card" style={{ "--i": 0 } as CSSProperties}>
          <h3><span className="galaxy-data-mark yes" aria-hidden="true">✓</span>What it keeps</h3>
          <ul>
            <li>Field names, such as “IC number” or “home address”</li>
            <li>Which data sets were affected, and how many people</li>
            <li>The timeline, the deadlines and who did what</li>
          </ul>
        </div>
        <div className="galaxy-more-card galaxy-data-card" data-urgent="" style={{ "--i": 1 } as CSSProperties}>
          <h3><span className="galaxy-data-mark no" aria-hidden="true">✕</span>What it never keeps</h3>
          <ul>
            <li>Real IC numbers, addresses, emails or phone numbers</li>
            <li>Copies of leaked files or screenshots</li>
            <li>A field name that looks like real data is refused</li>
          </ul>
        </div>
      </div>
    </div>
  </section>;
}

function ClosingBand() {
  return <section className="galaxy-wrap galaxy-more galaxy-cta" aria-labelledby="cta-title">
    <div className="galaxy-cta-panel">
      <span className="galaxy-cta-ring" aria-hidden="true" />
      <p className="galaxy-more-kicker" data-reveal="">Get started</p>
      <h2 id="cta-title" data-reveal=""><Words text="Be ready before the next breach" serif={[4, 5]} /></h2>
      <p className="galaxy-more-lead" data-reveal="">Sign in to see your incidents, deadlines and data inventory in one place.</p>
      <div className="galaxy-cta-actions">
        <Link className="galaxy-primary" href="/sign-in">Sign in to your workspace</Link>
        <a className="galaxy-outline" href="#features">See how it works</a>
      </div>
    </div>
  </section>;
}

function Footer() {
  return <footer className="galaxy-footer galaxy-wrap">
    <div className="galaxy-footer-top">
      <Link href="/" className="galaxy-brand" aria-label="Data Breach System home"><DataMark /><span>Data Breach System</span></Link>
      <a href="#top" className="galaxy-outline galaxy-to-top">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        Back to top
      </a>
    </div>
    <div className="galaxy-footer-bottom">
      <p>This is not legal advice. All incidents and figures shown are sample data.</p>
    </div>
  </footer>;
}

function FeatureIcon({ name }: { name: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "report" && <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></>}
    {name === "tasks" && <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M8 3v3m8-3v3M7 13l3 3 7-7" /></>}
    {name === "clock" && <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>}
    {name === "register" && <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 4v16m4-11h3m-3 6h3" /></>}
    {name === "user" && <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>}
    {name === "users" && <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>}
    {name === "shield" && <><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></>}
    {name === "database" && <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>}
    {name === "alert" && <><path d="M12 4 2.8 19.5a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5z" /><path d="M12 10v4.5m0 3v.2" /></>}
  </svg>;
}

// The logo: the original three-shard hexagon with its upper-right part dissolving into dust.
// Drawn once as public/logo-mark.svg so its gradients never clash between copies.
function DataMark() {
  return <img className="galaxy-mark" src="/logo-mark.svg" alt="" aria-hidden="true" width={44} height={51} />;
}

// Stars are generated from a fixed seed so the server and browser draw the same sky.
type Star = { x: number; y: number; r: number; o: number; fill: string; twinkle: number | null; delay: number };
const STARS: Star[] = (() => {
  let seed = 20261202;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const round = (n: number) => Math.round(n * 100) / 100;
  const fills = ["#e6edff", "#e6edff", "#e6edff", "#b9c8ff", "#b9c8ff", "#ffe0d2"];
  const make = (count: number, rMin: number, rMax: number, oMin: number, oMax: number) => Array.from({ length: count }, (_, index) => ({
    x: round(rnd() * 100), y: round(rnd() * 100),
    r: round(rMin + rnd() * (rMax - rMin)),
    o: round(oMin + rnd() * (oMax - oMin)),
    fill: fills[Math.floor(rnd() * fills.length)],
    twinkle: index % 6 === 0 ? round(3 + rnd() * 4) : null,
    delay: round(rnd() * -6),
  }));
  return [...make(190, .5, .95, .35, .8), ...make(34, 1, 1.4, .6, .95), ...make(7, 1.7, 2.1, .85, 1)];
})();

function SpaceBackdrop() {
  return <div className="galaxy-space" aria-hidden="true">
    <svg className="galaxy-stars" width="100%" height="100%" focusable="false">
      {STARS.map((star, index) => <g key={index}>
        <circle className={star.twinkle ? "galaxy-twinkle" : undefined} cx={`${star.x}%`} cy={`${star.y}%`} r={star.r} fill={star.fill} opacity={star.o}
          style={star.twinkle ? { animationDuration: `${star.twinkle}s`, animationDelay: `${star.delay}s` } : undefined} />
      </g>)}
    </svg>
  </div>;
}

// The orbit is a tilted ellipse drawn as a path, so the moving dot can follow it
// with CSS motion path and stay round (scaling a circle would flatten the dot).
const ORBIT_PATH = "M371.7 123.5 L375.5 133.7 L377.9 144.4 L378.9 155.5 L378.6 166.9 L377.0 178.6 L374.0 190.4 L369.6 202.3 L364.0 214.2 L357.1 226.0 L349.0 237.6 L339.8 248.9 L329.6 259.9 L318.3 270.4 L306.1 280.3 L293.2 289.6 L279.5 298.3 L265.2 306.2 L250.4 313.3 L235.3 319.5 L219.8 324.8 L204.3 329.2 L188.7 332.6 L173.1 335.0 L157.8 336.3 L142.8 336.7 L128.2 335.9 L114.2 334.2 L100.9 331.4 L88.2 327.6 L76.5 322.9 L65.7 317.2 L55.9 310.6 L47.2 303.2 L39.6 295.0 L33.3 286.0 L28.3 276.5 L24.5 266.3 L22.1 255.6 L21.1 244.5 L21.4 233.1 L23.0 221.4 L26.0 209.6 L30.4 197.7 L36.0 185.8 L42.9 174.0 L51.0 162.4 L60.2 151.1 L70.4 140.1 L81.7 129.6 L93.9 119.7 L106.8 110.4 L120.5 101.7 L134.8 93.8 L149.6 86.7 L164.7 80.5 L180.2 75.2 L195.7 70.8 L211.3 67.4 L226.9 65.0 L242.2 63.7 L257.2 63.3 L271.8 64.1 L285.8 65.8 L299.1 68.6 L311.8 72.4 L323.5 77.1 L334.3 82.8 L344.1 89.4 L352.8 96.8 L360.4 105.0 L366.7 114.0 L371.7 123.5Z";

function Orbit() {
  return <svg className="galaxy-orbit" viewBox="0 0 400 400" focusable="false">
    <path d={ORBIT_PATH} fill="none" stroke="#c6d3ff" strokeOpacity=".38" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    <g className="galaxy-orbit-dot" style={{ offsetPath: `path("${ORBIT_PATH}")` }}>
      <circle r="9" fill="#9db4ff" opacity=".28" />
      <circle r="3.4" fill="#fff" />
    </g>
  </svg>;
}

function fly(delay: number) {
  return { "data-fly": "", style: { "--fly-delay": `${delay}s` } as CSSProperties };
}

// A sample deadline that ticks down every second, so the 72-hour idea is visible at a glance.
const COUNTDOWN_START = 52 * 3600 + 14 * 60 + 9;
function Countdown() {
  const [left, setLeft] = useState(COUNTDOWN_START);
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(value => (value > 0 ? value - 1 : COUNTDOWN_START)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(left / 3600), minutes = Math.floor(left / 60) % 60, seconds = left % 60;
  return <div className="galaxy-countdown">
    <span className="galaxy-countdown-label">Time left to notify the Commissioner</span>
    <span className="galaxy-countdown-time" aria-hidden="true">{pad(hours)}<i>:</i>{pad(minutes)}<i>:</i>{pad(seconds)}</span>
    <span className="sr-only">About 52 hours left</span>
  </div>;
}

function Scene() {
  return <>
    <div data-late=""><Orbit /></div>
    <div className="galaxy-record-position" {...fly(1.6)}>
      <article className="galaxy-record" aria-label="Example incident response">
        <div className="galaxy-record-top"><span>Example incident</span><span className="galaxy-status">In response</span></div>
        <div className="galaxy-record-heading"><span className="galaxy-document"><FeatureIcon name="report" /></span><div><small>One shared record</small><h2>Incident response</h2></div></div>
        <Countdown />
        <ul>
          <li><span className="galaxy-check" aria-hidden="true">✓</span><div><strong>Incident reported</strong><small>The details are in one place</small></div></li>
          <li><span className="galaxy-check" aria-hidden="true">✓</span><div><strong>Officer assigned</strong><small>Every action has an owner</small></div></li>
          <li><span className="galaxy-check" aria-hidden="true">✓</span><div><strong>Deadline tracked</strong><small>The next step stays visible</small></div></li>
        </ul>
      </article>
    </div>
  </>;
}

// The opening: a glass box alone in the middle of the screen. Its lid lifts,
// light spills out, and the page's content flies out of it to its place.
function Unboxing() {
  return <div className="galaxy-unbox" aria-hidden="true">
    <p className="galaxy-skip-hint">Click anywhere to skip</p>
    <div className="galaxy-box-position">
      <div className="galaxy-box">
        {["back", "left", "right", "bottom", "front"].map(face => <div key={face} className={`galaxy-box-face ${face}`} />)}
        {/* The lid has a top plate, an underside and a rim, hinged at the back edge. */}
        <div className="galaxy-lid-hinge">
          <div className="galaxy-box-face lid" />
          <div className="galaxy-box-face lid lid-top" />
          <i className="galaxy-lid-rim front" /><i className="galaxy-lid-rim left" /><i className="galaxy-lid-rim right" />
        </div>
        <div className="galaxy-box-core" />
      </div>
      <div className="galaxy-beam" />
      <div className="galaxy-particles">
        {Array.from({ length: 28 }, (_, index) => <i key={index} style={{
          "--x": `${Math.round(Math.cos(index * 2.4) * (90 + index * 5))}px`,
          "--y": `${-110 - (index % 8) * 26}px`,
          "--delay": `${(1.15 + (index % 7) * .07).toFixed(2)}s`,
          "--size": `${2 + index % 3}px`,
        } as CSSProperties} />)}
      </div>
    </div>
  </div>;
}

const INTRO_KEY = "galaxy-intro-seen";
const INTRO_MS = 3400;

export default function GalaxyLanding({ introSeen = false }: { introSeen?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [enhanced, setEnhanced] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [paused, setPaused] = useState(false);
  // The server decides from the session cookie, so a returning visitor never
  // sees the content hidden first. Reduced motion is handled in CSS.
  const [intro, setIntro] = useState<"play" | "done">(introSeen ? "done" : "play");

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { setReduced(preference.matches); setEnhanced(true); };
    update();
    preference.addEventListener("change", update);
    // A cookie with no expiry lasts until the browser closes, across all tabs.
    const seen = document.cookie.split("; ").includes(`${INTRO_KEY}=1`);
    document.cookie = `${INTRO_KEY}=1; path=/; SameSite=Lax`;
    if (seen || preference.matches || location.hash) setIntro("done");
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const landing = root.current;
    if (intro !== "play" || !landing) return;
    // Start each item at the box so it looks like it comes out of it.
    const box = landing.querySelector(".galaxy-box-position")?.getBoundingClientRect();
    if (box) {
      const bx = box.left + box.width / 2, by = box.top + box.height / 2;
      landing.querySelectorAll<HTMLElement>("[data-fly]").forEach(item => {
        const r = item.getBoundingClientRect();
        item.style.setProperty("--fx", `${Math.round(bx - (r.left + r.width / 2))}px`);
        item.style.setProperty("--fy", `${Math.round(by - (r.top + r.height / 2))}px`);
      });
    }
    // Any click, key, scroll or touch skips straight to the finished page.
    const skip = () => setIntro("done");
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach(name => window.addEventListener(name, skip, { passive: true }));
    const timer = window.setTimeout(skip, INTRO_MS);
    return () => { window.clearTimeout(timer); events.forEach(name => window.removeEventListener(name, skip)); };
  }, [intro]);

  useEffect(() => {
    const landing = root.current;
    if (!landing) return;
    // Pause every animation on the page together, including when it is offscreen.
    let inView = true;
    const sync = () => landing.getAnimations({ subtree: true }).forEach(animation => {
      if (!(animation instanceof CSSAnimation)) return;
      if (animation.playState === "finished") return;
      if (paused || document.hidden || !inView) animation.pause();
      else if (animation.playState === "paused") animation.play();
    });
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    observer.observe(landing.querySelector(".galaxy-hero") ?? landing);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", sync); };
  }, [paused, enhanced, reduced, intro]);

  useEffect(() => {
    const landing = root.current;
    if (!landing || !enhanced) return;
    // Each heading, paragraph and card group animates on its own when it reaches the
    // lower third of the screen, and resets once it is fully below the screen again,
    // so scrolling back up and down replays it. Content above the reader stays put.
    const show = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.setAttribute("data-shown", "");
    }), { rootMargin: "0px 0px -28% 0px" });
    const reset = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting && entry.boundingClientRect.top > 0) entry.target.removeAttribute("data-shown");
    }));
    landing.querySelectorAll("[data-reveal]").forEach(node => { show.observe(node); reset.observe(node); });
    return () => { show.disconnect(); reset.disconnect(); };
  }, [enhanced]);

  // The header sticks to the top once the page scrolls, and its highlight follows the
  // section in the middle of the screen.
  const [scrolled, setScrolled] = useState(false);
  const [current, setCurrent] = useState("main");
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const ids = ["main", "features", "roles", "privacy"];
    const spy = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) setCurrent(entry.target.id === "galaxy-hero" ? "main" : entry.target.id);
    }), { rootMargin: "-45% 0px -50% 0px" });
    ids.forEach(id => { const node = id === "main" ? document.getElementById("galaxy-hero") : document.getElementById(id); if (node) spy.observe(node); });
    return () => { window.removeEventListener("scroll", onScroll); spy.disconnect(); };
  }, []);

  // Soft cursor spotlight on glass surfaces (mouse and pen only).
  useEffect(() => {
    const landing = root.current;
    if (!landing || !window.matchMedia("(hover: hover)").matches) return;
    const surfaces = ".galaxy-more-card, .galaxy-role-tab, .galaxy-feature, .galaxy-cta-panel";
    const move = (event: PointerEvent) => {
      const surface = (event.target as Element | null)?.closest?.(surfaces) as HTMLElement | null;
      if (!surface) return;
      const box = surface.getBoundingClientRect();
      surface.style.setProperty("--mx", `${event.clientX - box.left}px`);
      surface.style.setProperty("--my", `${event.clientY - box.top}px`);
    };
    landing.addEventListener("pointermove", move);
    return () => landing.removeEventListener("pointermove", move);
  }, []);

  function replay() {
    setPaused(false);
    setIntro("done");
    requestAnimationFrame(() => requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      setIntro("play");
    }));
  }

  // The page is one big glass frame floating over a nebula.
  return <div className="galaxy-page">
  <div className="galaxy-landing" id="top" ref={root} data-intro={intro} data-motion={enhanced && !reduced ? "on" : "off"}>
    <SpaceBackdrop />
    <Unboxing />
    <a className="galaxy-skip" href="#main">Skip to content</a>
    <header className="galaxy-header galaxy-wrap" data-late="" data-scrolled={scrolled ? "" : undefined}>
      <Link href="/" className="galaxy-brand" aria-label="Data Breach System home"><DataMark /><span>Data Breach System</span></Link>
      <nav className="galaxy-nav" aria-label="Main navigation">
        {[["main", "Overview"], ["features", "Features"], ["roles", "Roles"], ["privacy", "Your data"]].map(([id, label]) =>
          <a key={id} href={`#${id}`} aria-current={current === id ? "location" : undefined}>{label}</a>)}
      </nav>
      <Link href="/sign-in" className="galaxy-outline">Sign in</Link>
    </header>
    <main id="main">
      <section className="galaxy-hero galaxy-wrap" id="galaxy-hero" aria-labelledby="galaxy-title">
        <div className="galaxy-intro">
          <p className="galaxy-eyebrow" {...fly(1.8)}>Your breach response workspace</p>
          <h1 id="galaxy-title" {...fly(1.85)}><span>Report.</span>{" "}<span className="galaxy-title-accent">Respond.</span>{" "}<span className="galaxy-title-end">Stay on track.</span></h1>
          <p className="galaxy-intro-copy" {...fly(1.95)}>Malaysia's PDPA gives you 72 hours to notify the Commissioner. Record the breach, assign the work and watch the clock, all in one place.</p>
          <div {...fly(2.05)}>
            <Link className="galaxy-primary" href="/sign-in">Sign in to your workspace</Link>
          </div>
        </div>
        <div className="galaxy-stage">
          <div className="galaxy-scene"><Scene /></div>
          {enhanced && !reduced && <div className="galaxy-controls" role="group" aria-label="Page animation" data-late="">
            <button type="button" className="galaxy-replay" onClick={replay} aria-label="Replay the opening animation">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2 6M4 5v6h6" /></svg>
              <span aria-hidden="true">Replay</span>
            </button>
            <button type="button" onClick={() => setPaused(value => !value)} aria-label={paused ? "Resume animation" : "Pause animation"}>
              <svg viewBox="0 0 24 24" aria-hidden="true">{paused ? <path d="m9 5 11 7-11 7z" /> : <path d="M9 5v14m6-14v14" />}</svg>
              <span aria-hidden="true">{paused ? "Resume" : "Pause"}</span>
            </button>
          </div>}
        </div>
        <ResponsePreview countUp={intro === "play"} />
      </section>
      <FeaturesSection />
      <RolesSection />
      <DataSection />
      <ClosingBand />
    </main>
    <Footer />
  </div>
  </div>;
}
