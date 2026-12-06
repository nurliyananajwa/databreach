import Link from "next/link";
import { TabStrip, type Tab } from "@/components/app/PageTabs";
import Sky from "@/components/app/Sky";
import Radar from "@/components/app/Radar";
import GlassStack, { type StackItem } from "@/components/app/GlassStack";

// The top of every signed-in page: the night-sky band with the title, then the
// folder tabs (the current page's tab joins the light sheet below).
// Home (big) adds the radar and the glass card stack; other pages with a
// running deadline show the 72-hour clock as a glass card.
const today = new Intl.DateTimeFormat("en-MY", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default function PageHeader({ title, intro, eyebrow, big = false, ring, ringLabel, meta, action, tabs, deadline = null, stack, children }: {
  title: string; intro?: string; eyebrow?: React.ReactNode; big?: boolean;
  /** The views inside this page (Inventory: All, Sensitive...). Shown only when there are two or more. */
  tabs?: Tab[];
  /** Hours used on the 72-hour clock, or null when no clock is running. Leave out for no clock. Not shown on Home (the radar shows it). */
  ring?: number | null;
  /** Replaces the hours on the clock card ("time is up", "Notified in time"). */
  ringLabel?: string;
  /** Small status line under the intro (Home: role and status). */
  meta?: React.ReactNode;
  /** The one thing to do now: a button under the intro. */
  action?: { href: string; label: string; urgent?: boolean; tour?: string };
  /** Home only: the radar's deadline dot. "hot" (coral) in the last 24 hours and after. */
  deadline?: "hot" | "calm" | null;
  /** Home only: the glass cards that take turns in front. */
  stack?: StackItem[];
  children?: React.ReactNode;
}) {
  // Folder tabs only when the page really has parts to switch between;
  // a lone tab looks like something is missing.
  const tabbed = Boolean(tabs && tabs.length > 1);
  return (
    <>
    <div className={`hub-band${big ? " big" : ""}${tabbed ? " tabbed" : ""}`}>
      <Sky />
      {big && <Radar deadline={deadline} />}
      <div className="hub-hero">
        <div className="hub-hero-text">
          <small>{eyebrow ?? today.format(new Date())}</small>
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
          {meta && <div className="hub-meta">{meta}</div>}
          {action && <Link href={action.href} className={`hub-cta${action.urgent ? " urgent" : ""}`} data-tour={action.tour}>{action.label}</Link>}
        </div>
        {big ? stack && <GlassStack items={stack} /> : ring !== undefined && <ClockCard used={ring} label={ringLabel} />}
        {children && <div className="actions">{children}</div>}
      </div>
    </div>
    {tabbed && <TabStrip tabs={tabs!} />}
    </>
  );
}

// The 72-hour clock as a glass card: hours used and a thin bar that fills
// (coral in the last day). With no clock running it just says so.
function ClockCard({ used, label }: { used: number | null; label?: string }) {
  const h = used === null ? 0 : Math.max(0, Math.min(72, used));
  return (
    <div className="hub-glass hub-clock" role="img" aria-label={used === null ? (label ?? "No deadline clock running") : `${label ? label + ", " : ""}${Math.floor(h)} of 72 hours used`}>
      <small>72-hour clock</small>
      <b>{used === null || (h >= 72 && label) ? label ?? "All clear" : `${Math.floor(h)} of 72 h`}</b>
      {used !== null && <i className={h >= 48 ? "hot" : undefined}><i style={{ width: `${(h / 72) * 100}%` }} /></i>}
    </div>
  );
}
