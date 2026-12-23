import Link from "next/link";
import { TabStrip, type Tab } from "@/components/app/PageTabs";
import type { RingTone } from "@/components/app/hub/ClockRing";
import ClockPanel, { type DlRow } from "@/components/app/hub/ClockPanel";

// The top of every signed-in page: a white panel with the title, one action,
// and (when the page has them) its key figures on the right. A page with a
// 72-hour clock (an incident) gets the dark console instead, with the ring.
// The page's views follow as a row of pills.
const today = new Intl.DateTimeFormat("en-MY", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default function PageHeader({ title, intro, eyebrow, clock, meta, action, tabs, stats, children }: {
  title: string; intro?: string; eyebrow?: React.ReactNode;
  /** The views inside this page (Inventory: All, Sensitive...). Shown only when there are two or more. */
  tabs?: Tab[];
  /** The 72-hour clock: turns the header into the dark console with a ring. */
  clock?: { tone: RingTone; used: number; big: string; small: string; label: string; title: string; rows: DlRow[] };
  /** Small status pills under the intro. */
  meta?: React.ReactNode;
  /** The one thing to do now: a button under the intro. */
  action?: { href: string; label: string; urgent?: boolean; tour?: string };
  /** The page's few key figures, as small tiles on the right of the header. */
  stats?: { label: string; value: React.ReactNode; tone?: "warn" | "hot" }[];
  children?: React.ReactNode;
}) {
  // Views only when the page really has parts to switch between.
  const tabbed = Boolean(tabs && tabs.length > 1);
  return (
    <>
    <div className={`hub-band${clock ? " console" : ""}`}>
      <div className="hub-hero">
        <div className="hub-hero-text">
          <small>{eyebrow ?? today.format(new Date())}</small>
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
          {meta && <div className="hub-meta">{meta}</div>}
          {action && <Link href={action.href} className={`hub-cta${action.urgent ? " urgent" : ""}`} data-tour={action.tour}>{action.label}</Link>}
        </div>
        {clock && <ClockPanel clock={clock} title={clock.title} rows={clock.rows} />}
        {stats && stats.length > 0 && (
          <dl className="hub-stats">
            {stats.map((st) => (
              <div key={st.label} className={st.tone}>
                <dd>{st.value}</dd>
                <dt>{st.label}</dt>
              </div>
            ))}
          </dl>
        )}
        {children && <div className="actions">{children}</div>}
      </div>
    </div>
    {tabbed && <TabStrip tabs={tabs!} />}
    </>
  );
}
