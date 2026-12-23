import Link from "next/link";
import { TabStrip, type Tab } from "@/components/app/PageTabs";

// The top of every inner page: a pale panel with the title, one action, and
// (when the page has them) its key figures on the right as white tiles, a
// problem in solid colour. The page's views follow as a row of pills.
const today = new Intl.DateTimeFormat("en-MY", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default function PageHeader({ title, intro, eyebrow, meta, action, tabs, stats, children }: {
  title: string; intro?: string; eyebrow?: React.ReactNode;
  /** The views inside this page (Inventory: All, Sensitive...). Shown only when there are two or more. */
  tabs?: Tab[];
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
    <div className="hub-band">
      <div className="hub-hero">
        <div className="hub-hero-text">
          <small>{eyebrow ?? today.format(new Date())}</small>
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
          {meta && <div className="hub-meta">{meta}</div>}
          {action && <Link href={action.href} className={`hub-cta${action.urgent ? " urgent" : ""}`} data-tour={action.tour}>{action.label}</Link>}
        </div>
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
