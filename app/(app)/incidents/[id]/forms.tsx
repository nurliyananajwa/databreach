"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/app/hub/icons";
import { Message, useAction } from "@/components/app/FormAction";
import { CATEGORY, type Category } from "@/lib/inventory";
import { CRITERIA, INCIDENT_TYPES, JUDGEMENTS, RESULT_LABEL, TYPE_LABEL, decisionText, lowerFirst, type CriterionCode, type IncidentType } from "@/lib/incidents";
import { linkDataSet, recordDecision, runAssessment, saveExposure, saveRegisterDetails, setAwareTime, setType, unlinkDataSet } from "../actions";
import { toKlInput } from "@/lib/notices";
import { detailsIn, type Detail, type RegisterDetails } from "@/lib/register";

type Field = { id: string; name: string; category: string; sensitive: boolean };
export type LinkedSet = { id: string; code: string; name: string; fields: Field[] };
export type Rule = { code: CriterionCode; result: string; reason: string; answer?: boolean };

const label = (category: string) => CATEGORY[category as Category]?.label ?? category;

/** One response step. A finished step folds to its heading and a one-line
 *  summary, and opens on click, so the page stays short. */
export function Step({ n, id, title, tag, done, summary, children }: {
  n: number; id: string; title: string; tag?: string; done?: boolean; summary?: React.ReactNode; children: React.ReactNode;
}) {
  const heading = <h3 id={`${id}-h`} className="inv-h"><span className="inc-num" aria-hidden="true">{n}</span>{title}{tag && <span className="inc-chip">{tag}</span>}</h3>;
  if (done) {
    return (
      <details className="hub-card inc-step ip-fold" id={id} aria-labelledby={`${id}-h`}>
        <summary>{heading}{summary && <span className="ip-sum">{summary}</span>}</summary>
        {children}
      </details>
    );
  }
  return (
    <section className="hub-card inc-step" id={id} aria-labelledby={`${id}-h`}>
      {heading}
      {children}
    </section>
  );
}

// ------------------------------------------------------------ incident type
export function TypeForm({ incidentId, type }: { incidentId: string; type: IncidentType }) {
  const { state, pending, onSubmit } = useAction(setType);
  const [value, setValue] = useState(type);
  return (
    <form onSubmit={onSubmit} className="inc-type">
      <input type="hidden" name="incident" value={incidentId} />
      <select name="type" aria-label="Incident type" value={value} onChange={(e) => setValue(e.target.value as IncidentType)}>
        {INCIDENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
      </select>
      {value !== type && <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Save type"}</button>}
      <Message state={state} />
    </form>
  );
}

/** The time the business found out: shown, and correctable before the decision. */
export function AwareForm({ incidentId, awareAt, reportedAt, shown, reason, canChange }: {
  incidentId: string; awareAt: string; reportedAt: string; shown: string; reason: string | null; canChange: boolean;
}) {
  const { state, pending, onSubmit } = useAction(setAwareTime);
  const [open, setOpen] = useState(false);
  const old = Date.parse(reportedAt) - Date.parse(awareAt) > 30 * 864e5;
  return (
    <>
      {shown}
      {old && <span className="inc-hot"> · more than 30 days before the report: check it</span>}
      {reason && <span className="inc-aside">Corrected: {reason}</span>}
      {canChange && !open && <button type="button" className="inc-link" onClick={() => setOpen(true)}>Change</button>}
      {canChange && open && (
        <form onSubmit={onSubmit} className="inc-aware">
          <input type="hidden" name="incident" value={incidentId} />
          <label htmlFor="aware-at" className="sr-only">When the business found out (Malaysian time)</label>
          <input id="aware-at" type="datetime-local" name="aware_at" required defaultValue={toKlInput(new Date(awareAt))} max={toKlInput(new Date(reportedAt))} />
          <label htmlFor="aware-why" className="sr-only">Why it is being changed</label>
          <textarea id="aware-why" name="reason" rows={2} required minLength={10} maxLength={300} placeholder="Why, e.g. the post office called on Monday morning" />
          <p className="inv-note">The 72-hour clock moves with it. It locks once a decision is recorded.</p>
          <div className="inc-row">
            <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Save the time"}</button>
            <button type="button" className="inc-link" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <Message state={state} />
        </form>
      )}
    </>
  );
}

// ------------------------------------------------------------ 1. exposure
function Unlink({ incidentId, setId, code, exposedHere }: { incidentId: string; setId: string; code: string; exposedHere: number }) {
  const { state, pending, onSubmit } = useAction(unlinkDataSet);
  const [sure, setSure] = useState(false);
  return (
    <form onSubmit={onSubmit} className="inc-unlink">
      <input type="hidden" name="incident" value={incidentId} />
      <input type="hidden" name="set" value={setId} />
      {/* The keys matter: without them React reuses the same button, turns it into a
          submit button during the first click, and removes without asking. */}
      {exposedHere > 0 && !sure ? (
        <button key="ask" type="button" className="inc-link" onClick={() => setSure(true)} aria-label={`Remove ${code}`}>Remove</button>
      ) : (
        <button key="remove" type="submit" className="inc-link" disabled={pending} aria-label={sure ? undefined : `Remove ${code}`}>
          {exposedHere > 0 ? `Yes, remove it and its ${exposedHere} exposed field${exposedHere === 1 ? "" : "s"}` : "Remove"}
        </button>
      )}
      {sure && <button type="button" className="inc-link" onClick={() => setSure(false)}>Keep</button>}
      <Message state={state.error ? state : {}} />
    </form>
  );
}

export function ExposureCard({ incidentId, canEdit, linked, linkable, saved, gone, people, confirmed, exposed }: {
  incidentId: string; canEdit: boolean; linked: LinkedSet[]; linkable: { id: string; name: string }[];
  saved: string[]; gone: string[]; people: number | null; confirmed: boolean;
  exposed: { name: string; category: string; sensitive: boolean }[];
}) {
  const link = useAction(linkDataSet);
  const save = useAction(saveExposure);
  const [ticked, setTicked] = useState(() => new Set(saved));
  const [count, setCount] = useState(people?.toString() ?? "");
  const [toLink, setToLink] = useState("");

  // Take over the saved values when they change (after a save or a removal).
  const key = `${[...saved].sort().join()}|${people}`;
  const [seen, setSeen] = useState(key);
  if (key !== seen) { setSeen(key); setTicked(new Set(saved)); setCount(people?.toString() ?? ""); }

  // Only boxes that are on the page count (a removed data set takes its ticks with it).
  const shownTicks = linked.flatMap((s) => s.fields).filter((f) => ticked.has(f.id)).length;
  const dirty = count !== (people?.toString() ?? "") || shownTicks !== saved.length || saved.some((f) => !ticked.has(f));
  const toggle = (id: string, on: boolean) => setTicked((t) => { const n = new Set(t); if (on) n.add(id); else n.delete(id); return n; });

  if (!canEdit) {
    return (
      <Step n={1} id="exposed" title="What was exposed" tag={confirmed ? "Confirmed" : "Not confirmed"} done={confirmed} summary={exposedSummary(exposed.length, linked, people)}>
        {linked.length > 0 && <p className="inv-sub">Linked: {linked.map((s) => `${s.code} ${s.name}`).join(", ")}</p>}
        {exposed.length === 0 ? <p className="inv-sub">The exposed fields have not been confirmed yet.</p> : (
          <>
            <ul className="inv-ro-fields">
              {exposed.map((f, i) => (
                <li key={i}><b>{f.name}</b><span>{label(f.category)}</span>{f.sensitive && <span className="inv-flag sens">Sensitive</span>}</li>
              ))}
            </ul>
            <p className="inc-people">People affected: <b>{people?.toLocaleString("en-MY") ?? "not recorded"}</b></p>
          </>
        )}
      </Step>
    );
  }

  return (
    <Step n={1} id="exposed" title="What was exposed" tag={confirmed ? "Confirmed" : undefined} done={confirmed && gone.length === 0} summary={exposedSummary(saved.length, linked, people)}>
      <p className="inv-sub">Field names only. Never type real personal data here.</p>

      <ul className="inc-sets">
        {linked.map((s) => (
          <li key={s.id}>
            <span><b>{s.code} {s.name}</b> <small>linked data set</small></span>
            <Unlink key={`${s.id}-${saved.length}`} incidentId={incidentId} setId={s.id} code={s.code} exposedHere={s.fields.filter((f) => saved.includes(f.id)).length} />
          </li>
        ))}
      </ul>
      {linkable.length > 0 && (
        <form onSubmit={(e) => { link.onSubmit(e); setToLink(""); }} className="inc-linker">
          <input type="hidden" name="incident" value={incidentId} />
          <select name="set" aria-label="Data set to link" value={toLink} onChange={(e) => setToLink(e.target.value)}>
            <option value="">{linked.length ? "Link another data set…" : "Choose the data set involved…"}</option>
            {linkable.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button type="submit" className="hub-btn soft" disabled={!toLink || link.pending}>{link.pending ? "Linking…" : "Link"}</button>
        </form>
      )}
      <Message state={link.state} />
      {linked.length === 0 && (
        <p className="inv-sub">Link at least one data set to see its fields. Not listed? <Link href="/inventory">Add it to the inventory</Link> first.</p>
      )}

      {gone.length > 0 && (
        <p className="inc-warn"><Icon name="alert" className="size-4" />
          <span>{gone.join(", ")} {gone.length === 1 ? "was" : "were"} recorded as exposed but {gone.length === 1 ? "is" : "are"} no longer in the inventory. Saving again will drop {gone.length === 1 ? "it" : "them"} from this incident.</span>
        </p>
      )}

      {linked.length > 0 && (
        <form onSubmit={save.onSubmit}>
          <input type="hidden" name="incident" value={incidentId} />
          {linked.map((s) => (
            <fieldset key={s.id} className="inc-fields">
              <legend>{linked.length > 1 ? `Exposed from ${s.code}` : "Tick every field that was exposed"}</legend>
              {s.fields.length === 0 && <p className="inv-sub">This data set has no fields listed.</p>}
              {s.fields.map((f) => (
                <label key={f.id}>
                  <input type="checkbox" name="field" value={f.id} checked={ticked.has(f.id)} onChange={(e) => toggle(f.id, e.target.checked)} />
                  <span>{f.name}</span>
                  <small className={f.sensitive ? "sens" : undefined}>{label(f.category)}{f.sensitive && f.category !== "sensitive" ? ", sensitive" : ""}</small>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="inc-row">
            <div className="inv-field inc-count">
              <label htmlFor="people">People affected (best estimate)</label>
              <input id="people" name="people" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
            </div>
            <button type="submit" className="hub-btn" disabled={save.pending}>{save.pending ? "Saving…" : "Save"}</button>
          </div>
          {dirty && confirmed && <p className="inv-note">Not saved yet. The assessment uses what was last saved.</p>}
          <Message state={dirty && save.state.ok ? {} : save.state} />
        </form>
      )}
    </Step>
  );
}

function exposedSummary(fields: number, linked: LinkedSet[], people: number | null) {
  return `${fields} ${fields === 1 ? "field" : "fields"} from ${linked.map((s) => s.code).join(", ") || "no data set"} · ${people?.toLocaleString("en-MY") ?? "?"} ${people === 1 ? "person" : "people"} affected`;
}

// ------------------------------------------------------------ 2. assessment
export function AssessmentCard({ incidentId, canEdit, confirmed, run, stale, rules }: {
  incidentId: string; canEdit: boolean; confirmed: boolean; run: number; stale: boolean; rules: Rule[];
}) {
  const { state, pending, onSubmit } = useAction(runAssessment);
  const unanswered = rules.some((r) => r.result === "needs_judgement");
  const [editing, setEditing] = useState(false);
  const [answers, setAnswers] = useState<Record<string, { answer: string; reason: string }>>(() => fromRules(rules, stale));

  // New run or changed facts: close the form. After changed facts the old
  // answers are cleared, so each question is thought about again.
  const key = `${run}|${stale}`;
  const [seen, setSeen] = useState(key);
  if (key !== seen) { setSeen(key); setEditing(false); setAnswers(fromRules(rules, stale)); }

  const asking = canEdit && confirmed && (!run || stale || unanswered || editing);
  const set = (code: string, patch: Partial<{ answer: string; reason: string }>) =>
    setAnswers((a) => ({ ...a, [code]: { ...a[code], ...patch } }));

  return (
    <Step n={2} id="assessment" title="Assessment" tag={run ? (stale ? `Run ${run}, out of date` : `Run ${run}`) : undefined}
      done={run > 0 && !stale && !unanswered && !editing} summary={`${rules.filter((r) => r.result === "met").length} of ${rules.length} harm rules met`}>
      {!confirmed && <p className="inv-sub">{canEdit ? "Save step 1 first. The rules check the exposed fields and the number of people." : "Not assessed yet."}</p>}
      {confirmed && !run && !canEdit && <p className="inv-sub">Not assessed yet.</p>}
      {stale && run > 0 && (
        <p className="inc-warn"><Icon name="alert" className="size-4" /><span>The exposed data changed after this assessment. {canEdit ? "Assess again." : "It needs to be run again."}</span></p>
      )}
      {run > 0 && (
        <ul className={`inc-rules${stale ? " old" : ""}`}>
          {rules.map((r) => (
            <li key={r.code}>
              <span><b>{CRITERIA[r.code]}</b><small>{r.answer === undefined ? r.reason : `Answered: ${r.reason}`}</small></span>
              <span className={`inc-chip${r.result === "met" ? " hot" : ""}`}>{r.answer === undefined ? RESULT_LABEL[r.result] ?? r.result : r.answer ? "Yes" : "No"}</span>
            </li>
          ))}
        </ul>
      )}
      {asking && (
        <form onSubmit={onSubmit} className="inc-ask">
          <input type="hidden" name="incident" value={incidentId} />
          {!run && <p className="inv-sub">Four rules are checked automatically. These two need your judgement.</p>}
          {JUDGEMENTS.map((j) => (
            <fieldset key={j.code}>
              <legend>{j.question}</legend>
              <div className="inc-yesno">
                {["yes", "no"].map((v) => (
                  <label key={v}>
                    <input type="radio" name={j.code} value={v} checked={answers[j.code]?.answer === v} onChange={() => set(j.code, { answer: v })} required />
                    {v === "yes" ? "Yes" : "No"}
                  </label>
                ))}
              </div>
              <div className="inv-field">
                <label htmlFor={`${j.code}-why`}>Why? <span>(at least 10 characters)</span></label>
                <input id={`${j.code}-why`} name={`${j.code}_reason`} value={answers[j.code]?.reason ?? ""} onChange={(e) => set(j.code, { reason: e.target.value })} required minLength={10} maxLength={500} />
              </div>
            </fieldset>
          ))}
          <div className="inc-row">
            <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Checking…" : run ? "Assess again" : "Run the assessment"}</button>
            {editing && !stale && <button type="button" className="inc-link" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
        </form>
      )}
      {canEdit && confirmed && !asking && <button type="button" className="hub-btn soft" onClick={() => setEditing(true)}>Change answers and assess again</button>}
      <Message state={asking || !state.ok ? { error: state.error } : state} />
    </Step>
  );
}
function fromRules(rules: Rule[], blank: boolean) {
  return Object.fromEntries(JUDGEMENTS.map((j) => {
    const r = blank ? undefined : rules.find((x) => x.code === j.code);
    return [j.code, { answer: r?.answer === undefined ? "" : r.answer ? "yes" : "no", reason: r?.answer === undefined ? "" : r.reason }];
  }));
}

// ------------------------------------------------------------ 3. decision
type Current = { id: string; text: string; commissioner: boolean; subjects: boolean; reason: string; by: string; at: string };

export function DecisionCard({ incidentId, canEdit, ready, run, outOfDate, suggestion, current }: {
  incidentId: string; canEdit: boolean; ready: boolean; run: number; outOfDate: boolean;
  suggestion: { commissioner: boolean; subjects: boolean; because: string[]; idOnly?: boolean } | null; current: Current | null;
}) {
  const { state, pending, onSubmit } = useAction(recordDecision);
  const start = () => ({ commissioner: suggestion?.commissioner ?? false, subjects: suggestion?.subjects ?? false, reason: "" });
  const [v, setV] = useState(start);
  const [editing, setEditing] = useState(false);

  // A new assessment or decision starts the form again from the suggestion.
  const key = `${run}|${ready}|${current?.id}`;
  const [seen, setSeen] = useState(key);
  if (key !== seen) { setSeen(key); setV(start()); setEditing(false); }

  const asking = canEdit && ready && (!current || outOfDate || editing);
  const differs = suggestion && (v.commissioner !== suggestion.commissioner || v.subjects !== suggestion.subjects);

  return (
    <Step n={3} id="decision" title="Decision" tag={current ? (outOfDate ? "Out of date" : "Recorded") : undefined}
      done={Boolean(current) && !outOfDate && !editing} summary={current ? `${current.text} · ${current.by}` : undefined}>
      {current && (
        <div className={`inc-record${outOfDate ? " old" : ""}`}>
          <b>{current.text}</b>
          <p>{current.reason}</p>
          <small>{current.by} · {current.at}</small>
        </div>
      )}
      {!ready && (
        <p className="inv-sub">{!canEdit
          ? current ? "" : "No decision yet."
          : current && !outOfDate ? "" : "Finish the assessment first. A decision is recorded against the latest assessment."}</p>
      )}
      {asking && suggestion && (
        <form onSubmit={onSubmit} className="inc-ask">
          <input type="hidden" name="incident" value={incidentId} />
          <input type="hidden" name="run" value={run} />
          <div className="inc-suggest">
            <b>Suggested: {lowerFirst(decisionText({ notify_commissioner: suggestion.commissioner, notify_subjects: suggestion.subjects }))}.</b>
            <p>{suggestion.because.length ? `Because these are met: ${suggestion.because.join(", ")}.` : "Because no rule is met."} This is a suggestion; you decide.</p>
            {suggestion.idOnly && !suggestion.subjects && <p className="inc-hot">An ID number was exposed. Together with a name, an IC number can still be misused for identity fraud. Consider telling the Commissioner and the people affected.</p>}
          </div>
          <label className="inc-tick">
            <input type="checkbox" name="commissioner" checked={v.commissioner} onChange={(e) => setV((o) => ({ ...o, commissioner: e.target.checked, subjects: e.target.checked && o.subjects }))} />
            Notify the Commissioner
          </label>
          <label className="inc-tick">
            <input type="checkbox" name="subjects" checked={v.subjects} onChange={(e) => setV((o) => ({ ...o, subjects: e.target.checked, commissioner: e.target.checked || o.commissioner }))} />
            Notify the people affected
          </label>
          {!v.commissioner && <p className="inv-note">With nothing ticked, the incident is recorded in the register only and the notice deadlines are switched off.</p>}
          <div className="inv-field">
            <label htmlFor="why">Your reason <span>({differs ? "this differs from the suggestion, say why" : "at least 10 characters"})</span></label>
            <textarea id="why" name="reason" rows={3} value={v.reason} onChange={(e) => setV((o) => ({ ...o, reason: e.target.value }))} required minLength={10} maxLength={1000} />
          </div>
          <p className="inv-note">A recorded decision cannot be edited or deleted. You can record a newer one.</p>
          <div className="inc-row">
            <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Recording…" : "Record decision"}</button>
            {editing && !outOfDate && <button type="button" className="inc-link" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
        </form>
      )}
      {canEdit && ready && !asking && <button type="button" className="hub-btn soft" onClick={() => setEditing(true)}>Change the decision</button>}
      {/* "Decision recorded" must not sit under a decision that is now out of date. */}
      <Message state={state.ok && (outOfDate || asking) ? {} : state} />
    </Step>
  );
}

// ------------------------------------------------------------ for the register
export function RegisterCard({ incidentId, canEdit, details, early }: { incidentId: string; canEdit: boolean; details: RegisterDetails; early: boolean }) {
  const { state, pending, onSubmit } = useAction(saveRegisterDetails);
  const typed = detailsIn(details).filter((d) => d.typed);
  const read = detailsIn(details).filter((d) => !d.typed);
  const rows = (list: Detail[]) => list.map((d) => (
    <div key={d.key} className="wide"><dt>{d.label}</dt><dd className="inc-text">{details[d.key] ?? <span className="inv-muted">{d.typed ? "Not recorded yet" : "No data set linked yet"}</span>}</dd></div>
  ));
  return (
    // Folded once it is complete, or while the earlier steps are not done yet.
    <details className="hub-card ip-fold" id="register" aria-labelledby="register-h" open={!(typed.every((d) => details[d.key]) || early)}>
      <summary><h3 id="register-h" className="inv-h"><Icon name="book" />Details for the breach register<span className="inc-chip">{typed.filter((d) => details[d.key]).length} of {typed.length} filled in</span></h3>
        <span className="ip-sum">{typed.every((d) => details[d.key]) ? "Complete" : early ? "Fill these in once the decision is recorded" : "Still to fill in"}</span></summary>
      <p className="inv-sub">The register needs these for every breach, notified or not. A sent Commissioner notice fills in {typed.some((d) => d.key === "root_cause") ? "all but the root cause" : "all of them"}.</p>
      {canEdit ? (
        <form onSubmit={onSubmit} className="ntc-form">
          <input type="hidden" name="incident" value={incidentId} />
          {/* The key takes over new saved text, for example after a notice is sent. */}
          <div className="ntc-grid" key={typed.map((d) => details[d.key]).join("|")}>
            {typed.map((d) => (
              <div key={d.key} className={`inv-field${d.key === "data_records" ? " wide" : ""}`}>
                <label htmlFor={`reg-${d.key}`}>{d.label}{d.hint && <span> ({d.hint})</span>}</label>
                {d.key === "data_records"
                  ? <input id={`reg-${d.key}`} name={d.key} defaultValue={details[d.key] ?? ""} maxLength={2000} />
                  : <textarea id={`reg-${d.key}`} name={d.key} rows={4} defaultValue={details[d.key] ?? ""} maxLength={2000} />}
              </div>
            ))}
          </div>
          {read.length > 0 && <dl className="ntc-dl">{rows(read)}</dl>}
          <p className="inv-note">Never type real personal data here.</p>
          <div className="inc-row"><button type="submit" className="hub-btn soft" disabled={pending}>{pending ? "Saving…" : "Save for the register"}</button></div>
          <Message state={state} />
        </form>
      ) : <dl className="ntc-dl">{rows([...typed, ...read])}</dl>}
    </details>
  );
}
