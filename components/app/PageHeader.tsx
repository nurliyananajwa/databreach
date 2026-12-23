import Link from "next/link";
import { TabStrip, type Tab } from "@/components/app/PageTabs";

// The top of every signed-in page: a white panel with the title, one action,
// and (when the page has them) its key figures or the 72-hour clock on the right.
// The page's views follow as a row of pills.
const today = new Intl.DateTimeFormat("en-MY", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default function PageHeader({ title, intro, eyebrow, ring, ringLabel, meta, action, tabs, stats, children }: {
  title: string; intro?: string; eyebrow?: React.ReactNode;
  /** The views inside this page (Inventory: All, Sensitive...). Shown only when there are two or more. */
  tabs?: Tab[];
  /** Hours used on the 72-hour clock, or null when no clock is running. Leave out for no clock. */
  ring?: number | null;
  /** Replaces the hours on the clock tile ("3 days overdue", "Notified in time"). */
  ringLabel?: string;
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
        {ring !== undefined && <ClockCard used={ring} label={ringLabel} />}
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

// The 72-hour clock as a tile: hours used and a thin bar that fills
// (coral in the last day). With no clock running it just says so.
function ClockCard({ used, label }: { used: number | null; label?: string }) {
  const h = used === null ? 0 : Math.max(0, Math.min(72, used));
  return (
    <div className="hub-clock" role="img" aria-label={used === null ? (label ?? "No deadline clock running") : `${label ? label + ", " : ""}${Math.floor(h)} of 72 hours used`}>
      <small>72-hour clock</small>
      <b>{used === null || (h >= 72 && label) ? label ?? "All clear" : `${Math.floor(h)} of 72 h`}</b>
      {used !== null && <i className={h >= 48 ? "hot" : undefined}><i style={{ width: `${(h / 72) * 100}%` }} /></i>}
    </div>
  );
}
