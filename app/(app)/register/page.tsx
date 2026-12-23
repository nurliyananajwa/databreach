import { Fragment } from "react";
import Link from "next/link";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TabStrip, type Tab } from "@/components/app/PageTabs";
import "./register.css";
import Icon from "@/components/app/hub/icons";
import { Empty } from "@/components/app/hub/ui";
import { INCIDENT_TYPES, STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { applyFilters, decisionShort, detailsMissing, detailsIn, isNotified, isRegisterOnly, readDetails, readFilters, toldLate, years, type Filters, type RegisterRow } from "@/lib/register";

export const generateMetadata = titleFor("/register", "Breach register");

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const klDay = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const query = (f: Partial<Filters>) => {
  const p = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === "view" && v === "all")) as [string, string][]);
  return p.size ? `?${p}` : "";
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const db = await createClient();
  const [me, sp, regQ, detailsQ] = await Promise.all([requirePage("/register"), searchParams, db.rpc("breach_register"), db.rpc("register_details")]);
  const { details, failed } = readDetails(detailsQ);
  const all = (regQ.data ?? []) as RegisterRow[];
  const f = readFilters(sp);
  const rows = applyFilters(all, f);
  const notified = all.filter(isNotified);
  const late = all.filter(toldLate).length;
  const regOnly = all.filter(isRegisterOnly).length;

  const tabs: Tab[] = [
    { href: `/register${query({ ...f, view: "all" })}`, icon: "list", title: "All", sub: `${all.length} breach${all.length === 1 ? "" : "es"}`, current: f.view === "all" },
    { href: `/register${query({ ...f, view: "notified" })}`, icon: "mail", title: "Notified", sub: `${notified.length} notified`, current: f.view === "notified" },
    { href: `/register${query({ ...f, view: "register" })}`, icon: "book", title: "Register only", sub: `${regOnly} not notified`, current: f.view === "register" },
  ];
  const filtered = Boolean(f.q || f.type || f.year);

  // Number cards
  const neededC = all.filter((r) => r.decision_current && r.decision !== "Register only");
  const onTime = all.filter((r) => r.commissioner_sent_at && !toldLate(r)).length;
  const people = all.reduce((n, r) => n + (r.individuals_affected ?? 0), 0);
  // What still needs someone: a notice owed, or no current decision yet.
  const owes = (r: RegisterRow) => r.decision_current && (
    (r.decision !== "Register only" && !r.commissioner_sent_at)
    || (Boolean(r.decision?.startsWith("Notify the Commissioner and")) && !r.subjects_sent_at));
  const owedAll = all.filter((r) => r.status !== "closed" && (!r.decision_current || owes(r))).length;
  const attention = all.filter((r) => r.status !== "closed" && (!r.decision_current || owes(r))).slice(0, 3);
  const tone = (r: RegisterRow) => r.status === "closed" ? "done" : owes(r) || toldLate(r) ? "hot" : !r.decision_current ? "wait" : "ok";

  // Decisions, for the side panel: how the breaches were handled.
  const decided = all.filter((r) => r.decision_current);
  const kinds = [
    { k: "both", label: "Commissioner and people affected", n: decided.filter((r) => r.decision?.startsWith("Notify the Commissioner and")).length, c: "run" },
    { k: "c", label: "Commissioner only", n: decided.filter((r) => r.decision !== "Register only" && !r.decision?.startsWith("Notify the Commissioner and")).length, c: "run2" },
    { k: "reg", label: "Register only", n: decided.filter((r) => r.decision === "Register only").length, c: "calm" },
    { k: "none", label: "No current decision", n: all.length - decided.length, c: "warn" },
  ];
  const keepSoonest = all.map((r) => r.retain_until).filter((x): x is string => Boolean(x)).sort()[0];

  return (
    <main id="main" className="dash pg reg-pg">
      <section className="dash-panel reg-main" aria-labelledby="reg-top">
        <div className="dash-ph">
          <div><h1 id="reg-top">Breach register</h1><p>Every breach, notified or not. The law asks you to keep this for at least 2 years.</p></div>
          <a href={`/register/csv${query(f)}`} className="dash-cta" download title="Includes the reasons for each decision. Keep the file safe."><Icon name="inbox" />Download CSV</a>
        </div>
        <dl className="hub-stats il-stats">
          <div><dt>Breaches recorded</dt><dd>{all.length}</dd><small>all time</small></div>
          <div className={neededC.length && onTime === neededC.length ? "done" : undefined}><dt>Told in time</dt><dd>{onTime}</dd><small>of {neededC.length} needed</small></div>
          <div className={late ? "late" : undefined}><dt>Told late</dt><dd>{late}</dd><small>after 72 hours</small></div>
          <div><dt>People affected</dt><dd>{people.toLocaleString("en-MY")}</dd><small>best estimates</small></div>
        </dl>
        <TabStrip tabs={tabs} />
        {owedAll > 0 && (
          <section className="obs-attn reg-attn" aria-labelledby="att-h">
            <h2 id="att-h"><Icon name="alert" />Still needs someone</h2>
            <ul>
              {attention.map((r) => (
                <li key={r.incident_id}>
                  <Link href={`/incidents/${r.incident_id}${r.decision_current ? "?tab=notices" : "#decision"}`}>
                    <b>{r.code}</b>{" "}
                    {!r.decision_current ? (r.decision ? "decision out of date" : "waiting for a decision")
                      : !r.commissioner_sent_at && r.decision !== "Register only" ? "Commissioner not told yet" : "people affected not told yet"}
                    <Icon name="chev" />
                  </Link>
                </li>
              ))}
            </ul>
            {owedAll > attention.length && <p className="reg-more">and {owedAll - attention.length} more below</p>}
          </section>
        )}
        <div className="inv-listh"><div><h2 id="reg-h">{f.view === "notified" ? "Notified breaches" : f.view === "register" ? "Recorded, not notified" : "Every breach"} <span>{rows.length}</span></h2><p>Newest first · times in Malaysian time</p></div></div>
          <form className="reg-filters" method="get" role="search" aria-label="Filter the register">
            {f.view !== "all" && <input type="hidden" name="view" value={f.view} />}
            <div className="inv-field"><label htmlFor="q">Search</label><input id="q" name="q" defaultValue={f.q} placeholder="Code or title" maxLength={80} /></div>
            <div className="inv-field"><label htmlFor="type">Type</label>
              <select id="type" name="type" defaultValue={f.type}><option value="">Any type</option>{INCIDENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></div>
            <div className="inv-field"><label htmlFor="year">Year</label>
              <select id="year" name="year" defaultValue={f.year}><option value="">Any year</option>{years(all).map((y) => <option key={y}>{y}</option>)}</select></div>
            <button type="submit" className="hub-btn soft">Show</button>
            {filtered && <Link href={`/register${query({ view: f.view })}`} className="inc-link">Clear</Link>}
          </form>
          <p className="reg-note">The CSV includes the reason for each decision{details && " and the details of each breach"}. Keep the file safe. A breach is kept for 2 years after it is closed.</p>

          {regQ.error || failed ? <p role="alert" className="pg-quiet">The register could not be loaded. Please refresh the page.</p>
            : rows.length === 0 ? (
              <Empty icon="book" title={filtered || f.view !== "all" ? "Nothing matches" : "No breaches yet"}
                body={filtered ? "Try another search or clear the filters." : "Every reported breach appears here, whether it was notified or not."} />
            ) : (
              <table className="reg-table">
                <thead><tr>
                  <th scope="col">Breach</th><th scope="col">What was exposed</th><th scope="col">Decision</th>
                  <th scope="col">Notices</th><th scope="col">Stage</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => {
                    // Without a current decision nobody knows yet whether a notice is needed.
                    const wait = !r.decision_current;
                    const needC = r.decision !== "Register only";
                    const needS = Boolean(r.decision?.startsWith("Notify the Commissioner and"));
                    const told = (sent: string | null, need: boolean) =>
                      sent ? kl.format(new Date(sent)) : wait ? "after the decision" : need ? <b className="inc-hot">not yet</b> : "not needed";
                    const d = details?.get(r.incident_id);
                    return (
                      <Fragment key={r.incident_id}>
                      <tr className={`reg-${tone(r)}${d ? " has-extra" : ""}`}>
                        <th scope="row">
                          <Link href={`/incidents/${r.incident_id}`} className={`reg-code-tag ${tone(r)}`}>{r.code}</Link>
                          <span className="reg-title">{r.title}</span>
                          <small>{TYPE_LABEL[r.incident_type] ?? r.incident_type} · aware {kl.format(new Date(r.aware_at))}</small>
                        </th>
                        <td data-label="Exposed">
                          {r.data_types.length ? <span className="reg-clamp">{r.data_types.join(", ")}</span> : <span className="inv-muted">Not confirmed yet</span>}
                          <small>{r.individuals_affected !== null ? `${r.individuals_affected.toLocaleString("en-MY")} people` : "Number not known"}{r.sensitive && <> · <span className="inc-hot">sensitive</span></>}</small>
                          {d && <small>Data records: {d.data_records ?? "not recorded yet"}</small>}
                        </td>
                        <td data-label="Decision">
                          <span className={`inc-chip${r.decision && r.decision !== "Register only" ? " blue" : ""}`}>{decisionShort(r)}</span>
                          {r.decision && !r.decision_current && <small className="inc-hot">Out of date</small>}
                        </td>
                        <td data-label="Notices" className="reg-notices">
                          {wait && !r.commissioner_sent_at ? <span className="inv-muted">After the decision</span> : <>
                            <span className={r.commissioner_sent_at ? (toldLate(r) ? "late" : "sent") : needC ? "owed" : ""}>Commissioner: {told(r.commissioner_sent_at, needC)}{toldLate(r) && <> <span className="inc-chip hot reg-late">late</span></>}</span>
                            <span className={r.subjects_sent_at ? "sent" : needS ? "owed" : ""}>People affected: {told(r.subjects_sent_at, needS)}</span>
                          </>}
                        </td>
                        <td data-label="Stage">
                          {STATUS_LABEL[r.status] ?? r.status}
                          {r.retain_until && <small>Keep until {klDay.format(new Date(r.retain_until))}</small>}
                        </td>
                      </tr>
                      {d && (
                        <tr className={`reg-extra reg-${tone(r)}`}>
                          <td colSpan={5}>
                            {detailsIn(d).some((x) => x.key !== "data_records" && d[x.key]) ? (
                              <details>
                                <summary>Details of the breach<span className="sr-only"> {r.code}</span>{detailsMissing(d) > 0 && <span className="inv-muted"> · {detailsMissing(d)} not recorded yet</span>}</summary>
                                <dl className="ntc-dl">
                                  {detailsIn(d).filter((x) => x.key !== "data_records").map((x) => (
                                    <div key={x.key}><dt>{x.label}</dt><dd className="inc-text">{d[x.key] ?? <span className="inv-muted">Not recorded yet</span>}</dd></div>
                                  ))}
                                </dl>
                              </details>
                            ) : <span className="inv-muted">Details of the breach: not recorded yet.</span>}
                            {me.role === "dp_lead" && detailsMissing(d) > 0 &&
                              <Link href={`/incidents/${r.incident_id}#register`} className="inc-link reg-fill">Fill in<span className="sr-only"> the missing details of {r.code}</span></Link>}
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
      </section>

      <div className="reg-side pg-col">
        <section className="dash-panel" aria-labelledby="dec-h">
          <div className="dash-ph"><div><h2 id="dec-h">How each was handled</h2><p>The current decision of each breach</p></div></div>
          <ul className="reg-kinds">
            {kinds.map((k) => <li key={k.k} className={k.n ? k.c : "zero"}><b>{k.n}</b><span>{k.label}</span></li>)}
          </ul>
        </section>
        <section className="dash-panel" aria-labelledby="keep-h">
          <div className="dash-ph"><div><h2 id="keep-h">Keeping the record</h2></div></div>
          <p className="pg-quiet">A breach is kept for 2 years after it is closed, and cannot be deleted before then.</p>
          <p className="reg-keep">{keepSoonest ? <><small>The first one may be removed after</small><b>{klDay.format(new Date(keepSoonest))}</b></> : <><small>Nothing is closed yet</small><b>All kept</b></>}</p>
        </section>
      </div>
    </main>
  );
}
