"use client";

import { Fragment, useState } from "react";
import Icon from "@/components/app/hub/icons";
import { Message, useAction } from "@/components/app/FormAction";
import { klDateTime } from "@/lib/incidents";
import { recordMessageForDraft } from "@/lib/action-state";
import { DETAIL_MAX, FACTS, FALLBACK_HOURS, METHODS, NOTICE_NAME, STEPS, WRITTEN, addedLater, isAsked, maxLength, needsApproval, needsDetail, stepOf, toKlInput, writtenText, type Field, type Notice, type Recipient } from "@/lib/notices";
import { approveNotice, markFollowupDone, recordSent, saveNotice, startNotice } from "./notice-actions";

const kl = (iso: string) => klDateTime.format(new Date(iso));

export type NoticeView = {
  recipient: Recipient;
  notice: Notice | null;
  incidentId: string;
  role: "dp_lead" | "manager";
  canEdit: boolean;            // Compliance Officer, incident open
  canStart: boolean;           // the current decision needs this notice and none exists yet
  awareAt: string;             // for "sent after 72 hours"
  now: number;                 // the server's clock, so server and browser draw the same
  names: Record<string, string>;
  showIncident?: boolean;      // on the Approvals page
  note?: string;               // e.g. "Not needed by the current decision"
};

function Stepper({ recipient, step }: { recipient: Recipient; step: number }) {
  return (
    <ol className={`ntc-steps${needsApproval(recipient) ? "" : " two"}`} aria-label="Steps">
      {STEPS[needsApproval(recipient) ? "approval" : "direct"].map((s, i) => (
        <li key={s} className={i < step ? "done" : i === step ? "now" : undefined} aria-current={i === step ? "step" : undefined}>
          {i < step && <Icon name="check" />}{s}
        </li>
      ))}
    </ol>
  );
}

function factText(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "Not recorded";
  if (key === "aware_at" && typeof v === "string") return kl(v);
  if (Array.isArray(v)) return v.length ? v.join(", ") : "None listed";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return v.toLocaleString("en-MY");
  return String(v);
}

/** The notice as it stands, read-only. */
function Body({ notice }: { notice: Notice }) {
  const { recipient, draft } = notice;
  const asked = WRITTEN[recipient].filter((f) => isAsked(f, draft));
  const later = asked.filter((f) => addedLater(notice, f.key));
  return (
    <>
      <dl className="ntc-dl">
        {recipient === "commissioner" && FACTS.filter((f) => f.key in draft).map((f) => (
          <div key={f.key}><dt>{f.label}</dt><dd>{factText(f.key, draft[f.key])}</dd></div>
        ))}
        {asked.filter((f) => !later.includes(f)).map((f) => (
          <div key={f.key} className={f.options || f.date ? undefined : "wide"}><dt>{f.label}</dt><dd className="inc-text">{writtenText(f, draft) || <span className="inv-muted">{f.optional ? "None" : "Not written yet"}</span>}</dd></div>
        ))}
      </dl>
      {later.length > 0 && <p className="inv-note">Not in this notice, because the form got these parts after it was written: {later.map((f) => f.label).join("; ")}.</p>}
    </>
  );
}

/** A part answered from a list, with a box for the few words some answers need. */
function Choice({ id, f, value, detail, onChange }: { id: string; f: Field; value: unknown; detail: string; onChange: (value: string | string[]) => void }) {
  const chosen = Array.isArray(value) ? value.map(String) : value ? [String(value)] : [];
  const more = needsDetail(f, chosen);
  return (
    <div className={`inv-field${f.wide ? " wide" : ""}`}>
      {f.many ? (
        <fieldset className="ntc-ticklist">
          <legend>{f.label}{f.hint && <span> ({f.hint})</span>}</legend>
          {f.options!.map((o) => (
            <label key={o} className="inv-check"><input type="checkbox" name={f.key} value={o} checked={chosen.includes(o)}
              onChange={(e) => onChange(f.options!.filter((x) => (x === o ? e.target.checked : chosen.includes(x))))} />{o}</label>
          ))}
        </fieldset>
      ) : (
        <>
          <label htmlFor={id}>{f.label}{f.hint && <span> ({f.hint})</span>}</label>
          <select id={id} name={f.key} value={chosen[0] ?? ""} onChange={(e) => onChange(e.target.value)}>
            <option value="">Choose…</option>
            {f.options!.map((o) => <option key={o}>{o}</option>)}
          </select>
        </>
      )}
      {more && (
        <>
          <label htmlFor={`${id}-detail`}>{f.detailLabel}</label>
          <input id={`${id}-detail`} name={`${f.key}_detail`} defaultValue={detail} maxLength={f.max ?? DETAIL_MAX} />
        </>
      )}
    </div>
  );
}

function Editor({ v, save }: { v: NoticeView & { notice: Notice }; save: ReturnType<typeof useAction> }) {
  const { state, pending, onSubmit } = save;
  const n = v.notice;
  // The chosen answers decide which other boxes are shown.
  const [answers, setAnswers] = useState<Record<string, unknown>>(n.draft);
  return (
    <form onSubmit={onSubmit} className="ntc-form">
      <input type="hidden" name="incident" value={v.incidentId} />
      <input type="hidden" name="notice" value={n.id} />
      <input type="hidden" name="recipient" value={n.recipient} />
      {n.recipient === "commissioner" && (
        <details className="ntc-facts">
          <summary>Facts from the incident <span>· filled in again each time you save</span></summary>
          <dl className="ntc-dl">{FACTS.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{factText(f.key, n.draft[f.key])}</dd></div>)}</dl>
        </details>
      )}
      {n.recipient === "data_subjects" && <p className="inv-sub">The law asks this notice to cover these five things. Write in plain words: the people reading it are not lawyers.</p>}
      <div className="ntc-grid">
        {WRITTEN[n.recipient].filter((f) => isAsked(f, answers)).map((f) => (
          <Fragment key={f.key}>
            {f.section && <h3 className="ntc-sec">{f.section}</h3>}
            {f.options ? <Choice id={`${n.id}-${f.key}`} f={f} value={answers[f.key]} detail={String(n.draft[`${f.key}_detail`] ?? "")}
                onChange={(value) => setAnswers((o) => ({ ...o, [f.key]: value }))} />
              : (
              <div className={`inv-field${f.wide ? " wide" : ""}`}>
                <label htmlFor={`${n.id}-${f.key}`}>{f.label}{f.hint && <span> ({f.hint})</span>}{f.optional && <span> (if any)</span>}</label>
                {f.rows === 1
                  ? <input id={`${n.id}-${f.key}`} name={f.key} type={f.date ? "date" : "text"} defaultValue={String(n.draft[f.key] ?? "")} maxLength={f.date ? undefined : maxLength(f)} />
                  : <textarea id={`${n.id}-${f.key}`} name={f.key} rows={f.rows} defaultValue={String(n.draft[f.key] ?? "")} maxLength={maxLength(f)} />}
              </div>
            )}
          </Fragment>
        ))}
      </div>
      {n.recipient === "commissioner" && <p className="inv-note">If something is not known yet, write or choose &ldquo;Not known yet&rdquo;. You can send it later as extra information, within 30 days.</p>}
      <p className="inv-note">{n.recipient === "commissioner" ? "Apart from the contact person and the signer, never" : "Never"} paste real personal data (names, IC numbers, phone numbers) into a notice here.</p>
      <div className="inc-row">
        {needsApproval(n.recipient)
          ? <><button type="submit" name="intent" value="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Send for approval"}</button>
              <button type="submit" name="intent" value="save" className="hub-btn soft" disabled={pending}>Save draft</button></>
          : <button type="submit" name="intent" value="save" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Save draft"}</button>}
      </div>
      <Message state={state} />
    </form>
  );
}

function Review({ v }: { v: NoticeView & { notice: Notice } }) {
  const { state, pending, onSubmit } = useAction(approveNotice);
  const n = v.notice;
  return (
    <form onSubmit={onSubmit} className="ntc-form">
      <input type="hidden" name="notice" value={n.id} />
      <input type="hidden" name="incident" value={n.incident_id} />
      <div className="inv-field">
        <label htmlFor={`${n.id}-note`}>Note for {v.names[n.created_by ?? ""] ?? "the writer"} <span>(needed only to send it back)</span></label>
        <textarea id={`${n.id}-note`} name="note" rows={2} maxLength={500} />
      </div>
      <div className="inc-row">
        <button type="submit" name="intent" value="approve" className="hub-btn" disabled={pending}>Approve</button>
        <button type="submit" name="intent" value="return" className="hub-btn soft" disabled={pending}>Send back with note</button>
      </div>
      <Message state={state} />
    </form>
  );
}

function RecordSent({ v, without, draftRevision = 0 }: { v: NoticeView & { notice: Notice }; without?: boolean; draftRevision?: number }) {
  const { state, pending, onSubmit } = useAction(recordSent);
  const n = v.notice;
  const [at, setAt] = useState(() => toKlInput(new Date(v.now)));
  const late = n.recipient === "commissioner" && new Date(`${at}:00+08:00`).getTime() > new Date(v.awareAt).getTime() + 72 * 3.6e6;
  const methods = n.recipient === "data_subjects" ? METHODS.filter((m) => !m.includes("Commissioner") && m !== "Official online form") : METHODS.filter((m) => !m.includes("each person"));
  return (
    <form onSubmit={onSubmit} className="ntc-form">
      <input type="hidden" name="draft_revision" value={draftRevision} />
      <input type="hidden" name="incident" value={v.incidentId} />
      <input type="hidden" name="notice" value={n.id} />
      {without ? (
        <div className="inc-suggest hot">
          <b>Under 6 hours left and not approved yet.</b>
          <p>You may send it without the Manager&rsquo;s approval. Say why; the Manager is told and it shows in the History.</p>
        </div>
      ) : (
        <div className="inc-suggest">
          <b>{needsApproval(n.recipient) ? "Next: send it yourself, then record it here." : "When it is ready: send it yourself, then record it here."}</b>
          <p>The system never sends notices. {n.recipient === "data_subjects" ? "Send it to each person affected" : "Email it to the Commissioner or use the official form"}, then fill this in.{!needsApproval(n.recipient) && " Save the draft first: what is saved is what is kept as sent."}</p>
        </div>
      )}
      <div className="ntc-grid three">
        <div className="inv-field">
          <label htmlFor={`${n.id}-at`}>Sent on <span>(Malaysian time)</span></label>
          <input id={`${n.id}-at`} type="datetime-local" name="sent_at" value={at} onChange={(e) => setAt(e.target.value)} required />
        </div>
        <div className="inv-field">
          <label htmlFor={`${n.id}-how`}>How it was sent</label>
          <select id={`${n.id}-how`} name="method" required defaultValue="">
            <option value="" disabled>Choose…</option>
            {methods.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
        <div className="inv-field">
          <label htmlFor={`${n.id}-ref`}>Reference no. <span>(if any)</span></label>
          <input id={`${n.id}-ref`} name="reference" maxLength={40} />
        </div>
      </div>
      {without && (
        <div className="inv-field">
          <label htmlFor={`${n.id}-skip`}>Why it is going out without approval</label>
          <textarea id={`${n.id}-skip`} name="without_approval" rows={2} minLength={10} maxLength={300} required />
        </div>
      )}
      {late && (
        <div className="inv-field">
          <label htmlFor={`${n.id}-why`}>Reason for the delay <span className="inc-hot">needed: sent after the 72 hours</span></label>
          <textarea id={`${n.id}-why`} name="delay_reason" rows={2} minLength={10} maxLength={1000} defaultValue={String(n.draft.within_72h_detail ?? "")} required />
          {n.draft.within_72h === "Yes" && <p className="inv-note">This notice says it is sent within 72 hours. Correct that on what you send.</p>}
        </div>
      )}
      <div className="inc-row"><button type="submit" className="hub-btn" disabled={pending}>{pending ? "Recording…" : without ? "Record as sent without approval" : "Record as sent"}</button></div>
      <Message state={recordMessageForDraft(state, draftRevision)} />
    </form>
  );
}

function Start({ v }: { v: NoticeView }) {
  const { state, pending, onSubmit } = useAction(startNotice);
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="incident" value={v.incidentId} />
      <input type="hidden" name="recipient" value={v.recipient} />
      <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Starting…" : "Start the draft"}</button>
      <Message state={state} />
    </form>
  );
}

export default function NoticeCard(v: NoticeView) {
  const n = v.notice;
  // Keep save action state in the same parent that renders the record form.
  // The confirmed server response, rather than an effect, advances the revision.
  const save = useAction(saveNotice);
  const draftRevision = save.state.draftRevision ?? 0;
  const who = (id: string | null) => (id ? v.names[id] ?? "A former user" : "System");
  const title = v.showIncident && n ? `${n.incident_code} · ${NOTICE_NAME[v.recipient]}` : NOTICE_NAME[v.recipient];

  const direct = !needsApproval(v.recipient);
  const fallback = !direct && v.now >= new Date(v.awareAt).getTime() + FALLBACK_HOURS * 3.6e6;
  let tag = "Not started";
  if (n?.status === "draft") tag = "Draft";
  if (n?.status === "returned") tag = "Sent back";
  if (n?.status === "pending_approval") tag = `Written by ${who(n.created_by)} · ${kl(n.created_at)}`;
  if (n?.status === "approved") tag = `Approved by ${who(n.approved_by)} · ${kl(n.approved_at!)}`;
  if (n?.status === "sent") tag = `Sent · ${kl(n.sent_at!)}`;
  const tone = n?.status === "approved" || n?.status === "sent" ? " good" : n?.status === "returned" ? " hot" : "";

  let body: React.ReactNode;
  if (!n) {
    body = v.canEdit && v.canStart
      ? <><p className="inv-sub">{v.recipient === "commissioner" ? "The draft is filled in from this incident with the fields of the official form." : v.recipient === "data_subjects" ? "The draft starts from the Commissioner notice, in plain words for the people affected." : "Use this if something was not known when the first notice was sent."}</p><Start v={v} /></>
      : <p className="inv-sub">{v.note ?? "No draft yet."}</p>;
  } else {
    const nv = v as NoticeView & { notice: Notice };
    body = (
      <>
        {n.status === "returned" && n.review_note && (
          <p className="inc-warn"><Icon name="alert" className="size-4" /><span><b>Sent back:</b> {n.review_note}</span></p>
        )}
        {(n.status === "draft" || n.status === "returned") && v.canEdit ? <><Editor key={`${n.id}-${n.status}`} v={nv} save={save} />{(direct || fallback) && <RecordSent v={nv} without={!direct} draftRevision={draftRevision} />}</>
          : n.status === "approved" && v.canEdit ? <><details className="ntc-facts"><summary>The approved notice</summary><Body notice={n} /></details><RecordSent v={nv} /></>
          : n.status === "sent" ? <details className="ntc-facts"><summary>What was sent</summary><Body notice={n} /></details>
          : <Body notice={n} />}
        {n.status === "pending_approval" && v.role === "manager" && <Review key={n.id} v={nv} />}
        {n.status === "pending_approval" && v.role === "dp_lead" && <p className="inv-note">Waiting for the Manager. You will be told in your bell when it is approved or sent back.{!fallback && " If it is still waiting with under 6 hours left, you can send it without approval."}</p>}
        {n.status === "pending_approval" && v.canEdit && fallback && <RecordSent v={nv} without />}
        {(n.status === "draft" || n.status === "returned") && !v.canEdit && <p className="inv-note">Being written by {who(n.created_by)}.</p>}
        {n.status === "approved" && !v.canEdit && <p className="inv-note">Approved. Waiting for the Compliance Officer to send it and record it as sent.</p>}
        {n.status === "sent" && (
          <p className="ntc-sent"><Icon name="check" className="size-4" />Sent {kl(n.sent_at!)} by {who(n.sent_by)} · {n.method}{n.reference_no ? ` · ref. ${n.reference_no}` : ""}</p>
        )}
        {n.status === "sent" && n.sent_without_approval && (
          <p className="inc-warn"><Icon name="alert" className="size-4" /><span><b>Sent without approval:</b> {n.sent_without_approval}</span></p>
        )}
        {v.note && <p className="inv-note">{v.note}</p>}
      </>
    );
  }

  return (
    <section className={`hub-card ntc${n?.status === "sent" ? " is-sent" : ""}`} id={`notice-${v.recipient}`} aria-labelledby={`ntc-${n?.id ?? v.recipient}`}>
      <h2 id={`ntc-${n?.id ?? v.recipient}`} className="inv-h"><Icon name="mail" />{title}<span className={`inc-chip${tone}`}>{tag}</span></h2>
      {n && <Stepper recipient={n.recipient} step={stepOf(n.recipient, n.status)} />}
      {body}
    </section>
  );
}

/** The 30-day deadline is met when nothing more needs to be sent. */
export function NothingMore({ incidentId }: { incidentId: string }) {
  const { state, pending, onSubmit } = useAction(markFollowupDone);
  const [sure, setSure] = useState(false);
  return (
    <section className="hub-card" aria-labelledby="more-h">
      <h2 id="more-h" className="inv-h"><Icon name="check" />Nothing more to send?</h2>
      <p className="inv-sub">If the first notice already said everything, record that here. This meets the 30-day deadline.</p>
      <form onSubmit={onSubmit} className="inc-row">
        <input type="hidden" name="incident" value={incidentId} />
        {sure
          ? <><button key="yes" type="submit" className="hub-btn" disabled={pending}>Yes, nothing more to send</button><button type="button" className="inc-link" onClick={() => setSure(false)}>Cancel</button></>
          : <button key="ask" type="button" className="hub-btn soft" onClick={() => setSure(true)}>Nothing more to send</button>}
      </form>
      <Message state={state} />
    </section>
  );
}
