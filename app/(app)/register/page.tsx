import Link from "next/link";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/app/PageHeader";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import { Card, Empty, Meter } from "@/components/app/hub/ui";
import CountUp from "@/components/app/hub/CountUp";
import { INCIDENT_TYPES, STATUS_LABEL, TYPE_LABEL } from "@/lib/incidents";
import { applyFilters, decisionShort, isNotified, isRegisterOnly, readFilters, toldLate, years, type Filters, type RegisterRow } from "@/lib/register";

export const generateMetadata = titleFor("/register", "Breach register");

const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const klDay = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const query = (f: Partial<Filters>) => {
  const p = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === "view" && v === "all")) as [string, string][]);
  return p.size ? `?${p}` : "";
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const db = await createClient();
  const [, sp, regQ] = await Promise.all([requirePage("/register"), searchParams, db.rpc("breach_register")]);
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
  const closedN = all.filter((r) => r.closed_at).length;
  const people = all.reduce((n, r) => n + (r.individuals_affected ?? 0), 0);
  const sensitive = all.filter((r) => r.sensitive).length;
  const uncounted = all.filter((r) => r.individuals_affected === null).length;
  // What still needs someone: a notice owed, or no current decision yet.
  const owes = (r: RegisterRow) => r.decision_current && (
    (r.decision !== "Register only" && !r.commissioner_sent_at)
    || (Boolean(r.decision?.startsWith("Notify the Commissioner and")) && !r.subjects_sent_at));
  const owedAll = all.filter((r) => r.status !== "closed" && (!r.decision_current || owes(r))).length;
  const attention = all.filter((r) => r.status !== "closed" && (!r.decision_current || owes(r))).slice(0, 3);
  const tone = (r: RegisterRow) => r.status === "closed" ? "done" : owes(r) || toldLate(r) ? "hot" : !r.decision_current ? "wait" : "ok";

  return (
    <>
      <PageHeader tabs={tabs} title="Breach register" intro="Every breach, notified or not. The law asks you to keep this for at least 2 years." />
      <main id="main" className="hub-main">
        <div className="hub-grid">
          <Card icon="book" title="In the register" sub="Every breach, notified or not" delay={0.05}>
            <p className="hub-big"><CountUp value={all.length} /><small>breach{all.length === 1 ? "" : "es"}</small></p>
            <div className="hub-legend"><span>Open: {all.length - closedN}</span><span>Closed: {closedN}</span></div>
            <Meter value={closedN} max={all.length} label={`${closedN} of ${all.length} breaches are closed`} />
          </Card>
          <Card icon="clock" title="Commissioner told in time" sub="Within 72 hours of becoming aware" delay={0.1}>
            <p className="hub-big"><CountUp value={onTime} /><small>of {neededC.length} needed</small></p>
            <div className="hub-legend"><span className={late ? "warn" : undefined}>Late: {late}</span><span>Not yet: {neededC.filter((r) => !r.commissioner_sent_at).length}</span></div>
            <Meter value={onTime} max={neededC.length} label={`${onTime} of ${neededC.length} were told in time`} />
          </Card>
          <Card icon="person" title="People affected" sub="Across every breach, best estimates" delay={0.15}>
            <p className="hub-big"><CountUp value={people} /><small>people</small></p>
            <div className="hub-legend"><span className={sensitive ? "warn" : undefined}>Sensitive data: {sensitive} breach{sensitive === 1 ? "" : "es"}</span><span>Not counted yet: {uncounted}</span></div>
            <Meter value={all.length - uncounted} max={all.length} label={`${all.length - uncounted} of ${all.length} breaches have a confirmed number of people`} />
          </Card>

          <section className="hub-card reg-side" style={{ animationDelay: ".2s" }} aria-labelledby="att-h">
            <div className="hub-ch"><div>
              <h2 id="att-h"><Icon name="alert" />Still needs someone</h2>
              <p className="sub">A decision or a notice is still owed</p>
            </div></div>
            {attention.length ? (
              <ul className="reg-att">
                {attention.map((r) => (
                  <li key={r.incident_id}>
                    <Link href={`/incidents/${r.incident_id}${r.decision_current ? "?tab=notices" : "#decision"}`}>
                      <b>{r.code}</b>
                      <span>{!r.decision_current ? (r.decision ? "Decision out of date" : "Waiting for a decision")
                        : !r.commissioner_sent_at && r.decision !== "Register only" ? "Commissioner not told yet" : "People affected not told yet"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {owedAll > attention.length && <p className="reg-more">and {owedAll - attention.length} more in the list below</p>}
            {attention.length === 0 && <Empty icon="check" title="Nothing owed" body="Every breach has a current decision and every notice it needs." />}
          </section>

        <section className="hub-card reg-wide" style={{ animationDelay: ".25s" }} aria-labelledby="reg-h">
          <div className="hub-ch"><div>
            <h2 id="reg-h"><Icon name="book" />{f.view === "notified" ? "Notified breaches" : f.view === "register" ? "Recorded, not notified" : "Every breach"}</h2>
            <p className="sub">Newest first · times in Malaysian time</p>
          </div>
            <a href={`/register/csv${query(f)}`} className="hub-btn" download title="Includes the reasons for each decision. Keep the file safe.">Download CSV</a>
          </div>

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
          <p className="reg-note">The CSV includes the reason for each decision. Keep the file safe. A breach is kept for 2 years after it is closed.</p>

          {regQ.error ? <p role="alert" className="hub-msg-err">The register could not be loaded. Please refresh the page.</p>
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
                    return (
                      <tr key={r.incident_id} className={`reg-${tone(r)}`}>
                        <th scope="row">
                          <Link href={`/incidents/${r.incident_id}`}>{r.code}</Link>
                          <span className="reg-title">{r.title}</span>
                          <small>{TYPE_LABEL[r.incident_type] ?? r.incident_type} · aware {kl.format(new Date(r.aware_at))}</small>
                        </th>
                        <td data-label="Exposed">
                          {r.data_types.length ? <span className="reg-clamp">{r.data_types.join(", ")}</span> : <span className="inv-muted">Not confirmed yet</span>}
                          <small>{r.individuals_affected !== null ? `${r.individuals_affected.toLocaleString("en-MY")} people` : "Number not known"}{r.sensitive && <> · <span className="inc-hot">sensitive</span></>}</small>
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
                    );
                  })}
                </tbody>
              </table>
            )}
        </section>
        </div>
      </main>
    </>
  );
}
