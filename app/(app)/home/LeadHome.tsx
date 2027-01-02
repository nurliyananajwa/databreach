import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import Icon, { PAGE_ICON } from "@/components/app/hub/icons";
import type { RingTone } from "@/components/app/hub/ClockRing";
import { MENU } from "@/lib/roles";
import { KindColumns, NoticeRing } from "@/components/app/Charts";
import { KIND_GROUPS } from "@/lib/kinds";
import Pending from "@/components/app/hub/Pending";
import { BREACH_STEPS, peopleNoticeDue, stepOf } from "@/lib/steps";
import { dialOf, mainDeadline } from "@/components/app/hub/dial-of";
import { firstName } from "@/lib/names";
import { greeting } from "@/lib/greeting";
import { describeChange } from "@/lib/activity";
import type { HomeData } from "./page";
import HomeBoard, { type Breach } from "./HomeBoard";
import "./lead.css";

// Home for the Compliance Officer and the Manager. A short greeting, then one
// big strip that says what to do next, by when, and how much time is left;
// the open breaches under it (picking one shows it in the strip), beside two
// small charts; and one quiet row of other things worth a look. Every page is
// reached from the side menu. For the Manager, a notice waiting for approval
// comes first.

const mon = new Intl.DateTimeFormat("en-MY", { month: "short", timeZone: "Asia/Kuala_Lumpur" });
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const dayTime = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Inc = HomeData["incidents"][number];
// What each time limit asks for, before and after its due date.
const DUTY: Record<string, { by: string; was: string }> = {
  commissioner_72h: { by: "Tell the Commissioner by", was: "The Commissioner had to be told by" },
  subjects_7d: { by: "Tell the people affected by", was: "The people affected had to be told by" },
  followup_30d: { by: "Send the further information by", was: "The further information was due by" },
};

export default function LeadHome({ me, d }: { me: CurrentUser; d: HomeData }) {
  const now = Date.now();
  const failed = new Set<string>((d as { failed?: string[] }).failed ?? []);
  const broke = (...k: string[]) => k.some((x) => failed.has(x));
  const open = d.incidents;
  const manager = me.role === "manager";

  const step = (i: Inc) => stepOf(i.status, i.noNotice, i.redo, peopleNoticeDue(i.deadlines));
  const toneOf = (i: Inc): RingTone => {
    const r = mainDeadline(i.deadlines);
    return r ? dialOf(r, now).tone : step(i) >= 4 ? "done" : "idle";
  };
  const due = (i: Inc) => { const r = mainDeadline(i.deadlines); return r ? new Date(r.due_at).getTime() : Infinity; };
  const ranked = [...open].sort((a, b) => Number(step(a) >= 4) - Number(step(b) >= 4) || due(a) - due(b) || b.reportedAt.localeCompare(a.reportedAt));

  // First: the breach with the Commissioner deadline due first; with none
  // running, the most pressing unfinished one. For the Manager, a notice
  // waiting for approval comes before both.
  const approving = manager && d.approvals > 0 && open.some((i) => i.id === d.approvalIncident);
  const firstId = (approving ? d.approvalIncident : null) ?? d.deadline?.incidents?.id ?? ranked[0]?.id;
  const order = [...ranked.filter((i) => i.id === firstId), ...ranked.filter((i) => i.id !== firstId)];
  const SHOW = 5;
  const breaches: Breach[] = order.slice(0, SHOW).map((i) => {
    const r = mainDeadline(i.deadlines), k = step(i), tone = toneOf(i);
    const t = r && dialOf(r, now);
    const review = approving && i.id === d.approvalIncident;
    return {
      id: i.id, code: i.code, title: i.title, tone, step: k,
      share: t?.share ?? 0,
      note: review ? "A notice is waiting for your approval" : undefined,
      // only what is true: a running limit, or why there is none
      duty: r ? DUTY[r.type][t!.tone === "late" ? "was" : "by"] : i.noNotice ? "No one has to be told. It stays in the register." : k >= 4 ? "Every notice this breach needs is sent." : "No time limit is running for it now.",
      due: r ? `${dayTime.format(new Date(r.due_at))}.` : "",
      cta: review ? { href: "/approvals", label: "Review the notice" } : { href: `/incidents/${i.id}`, label: k < 4 && !manager ? BREACH_STEPS[k].label : `Open ${i.code}` },
      big: t ? t.big : i.noNotice ? "No notice" : k >= 4 ? "Done" : "No limit",
      unit: t ? t.unit : i.noNotice ? "needed" : k >= 4 ? "all notices sent" : "running",
      marks: t?.marks ?? [],
      time: cap(t ? t.text : i.noNotice ? "no notice needed" : k >= 4 ? "all sent" : "no limit running"),
      where: k < 4 ? BREACH_STEPS[k].short : r ? "Follow up" : "To close", date: day.format(new Date(i.reportedAt)),
    };
  });

  // one line under the greeting: how things stand
  const late = open.filter((i) => toneOf(i) === "late").length, soon = open.filter((i) => toneOf(i) === "warn").length;
  const state = broke("incidents", "deadlines") ? "" : !open.length ? "No breach is open."
    : `${plural(open.length, "breach is", "breaches are")} open. ${late ? `${late === 1 ? "One is" : `${late} are`} past the time limit.` : soon ? `${soon === 1 ? "One is" : `${soon} are`} due within 24 hours.` : "None is past its time limit."}`;

  const tasksOpen = Object.values(d.tasksBy).reduce((t, c) => t + c.open, 0);
  const tasksLate = Object.values(d.tasksBy).reduce((t, c) => t + c.late, 0);
  const unread = d.unread; // the bell's rule, so the two always agree
  // "Also for you": what needs action first, then the rest of the pages with
  // something to say. Overdue tasks, approvals, unread, data sets with no owner.
  const SLIDE: Record<string, { big: string; late?: boolean; urgent?: number }> = {
    "/tasks": broke("tasks") ? { big: "–" }
      : { big: tasksLate ? `${tasksLate} overdue` : tasksOpen ? `${tasksOpen} open` : "None open", late: tasksLate > 0, urgent: tasksLate > 0 ? 3 : 0 },
    "/inventory": broke("sets") ? { big: "–" }
      : { big: d.noOwner ? `${d.noOwner} with no owner` : plural(d.sets, "data set"), late: d.noOwner > 0, urgent: d.noOwner > 0 ? 1 : 0 },
    "/notifications": { big: unread ? `${unread} unread` : "All read", urgent: (unread ?? 0) > 0 ? 2 : 0 },
    "/approvals": { big: d.approvals ? `${d.approvals} waiting` : "Nothing waiting", urgent: d.approvals ? 3 : 0, late: d.approvals > 0 },
    "/users": broke("people") ? { big: "–" }
      : d.leads === 0 ? { big: "No Compliance Officer", late: true, urgent: 4 }
      : { big: plural(d.people, "person", "people") },
    "/audit": broke("audit") ? { big: "–" }
      : d.audit[0] ? { big: `Latest: ${describeChange(d.audit[0].table_name, d.audit[0].action)}` }
      : { big: "Quiet" },
  };
  // the notice already leading the strip is not repeated
  const also = MENU.filter((m) => m.roles.includes(me.role) && SLIDE[m.href] && !(approving && d.approvals === 1 && m.href === "/approvals"))
    .map((m) => ({ href: m.href, label: m.label, ...SLIDE[m.href] }))
    .sort((a, b) => (b.urgent ?? 0) - (a.urgent ?? 0)).slice(0, 4);

  const notices = d.record.onTime + d.record.late + d.record.overdue;
  const begun = d.byMonth.reduce((t, m) => t + m.n, 0);
  const side = (
    <div className="fp-side">
      <Link href="/reports" className="dash-panel fp-box">
        <h2>Breaches by month{broke("months") ? null : <small>{begun} in 6 months</small>}</h2>
        {broke("months") ? <p className="lh-quiet">Couldn&apos;t load the months.</p> : (
          <div className={`fp-chart${begun ? "" : " empty"}`} data-empty="None in the last 6 months">
            <KindColumns kinds={[...KIND_GROUPS]} months={d.byMonth.map((m, k) => ({ label: mon.format(new Date(m.month)), now: k === d.byMonth.length - 1, n: m.n, parts: KIND_GROUPS.map((g) => ({ key: g.key, n: m.kinds[g.key] })) }))} />
          </div>
        )}
        <Pending />
      </Link>
      <Link href="/register" className="dash-panel fp-box">
        <h2>Told within 72 hours</h2>
        {broke("notices72") ? <p className="lh-quiet">Couldn&apos;t load the notices.</p> : (
          <div className="fp-told">
            <NoticeRing onTime={d.record.onTime} late={d.record.late} overdue={d.record.overdue} />
            <dl className="fp-trio">
              <div><dt>On time</dt><dd>{d.record.onTime}</dd></div>
              <div><dt>Late</dt><dd>{d.record.late}</dd></div>
              <div className={d.record.overdue ? "late" : undefined}><dt>Overdue now</dt><dd>{d.record.overdue}</dd></div>
            </dl>
            {notices === 0 && <p className="sr-only">No Commissioner notice due yet</p>}
          </div>
        )}
        <Pending />
      </Link>
    </div>
  );

  return (
    <main id="main" className="dash lh fp">
      <header className="pg-top fp-title">
        <h1 id="fx-h">{greeting(now)}, {firstName(me.fullName)}</h1>
        <p>{state}</p>
      </header>
      {broke("incidents", "deadlines")
        ? <><section className="dash-panel"><p className="lh-quiet">Couldn&apos;t load the open breaches. Refresh the page to try again.</p></section>{side}</>
        : <HomeBoard breaches={breaches} total={open.length} steps={BREACH_STEPS.map((x) => x.short)} side={side} />}
      {also.length > 0 && (
        <nav className="fp-also" aria-label="Also for you" data-tour="features">
          <h2>Also for you</h2>
          {also.map((x) => (
            <Link key={x.href} href={x.href} className={x.late ? "late" : undefined}>
              <Icon name={PAGE_ICON[x.href] ?? "home"} /><span><b>{x.big}</b><small>{x.label}</small></span><Pending />
            </Link>
          ))}
        </nav>
      )}
    </main>
  );
}
