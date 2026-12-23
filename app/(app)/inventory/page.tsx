import Link from "next/link";
import { requirePage, titleFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Avatar from "@/components/app/Avatar";
import Pending from "@/components/app/hub/Pending";
import "./inventory.css";
import type { Tab } from "@/components/app/PageTabs";
import Icon from "@/components/app/hub/icons";
import { firstName } from "@/lib/names";
import InventoryList, { type Row } from "./InventoryList";

export const generateMetadata = titleFor("/inventory", "Data inventory");

type DbRow = {
  id: string; code: string; name: string; storage_location: string; status: "active" | "archived";
  approx_records: number | null;
  owner: { full_name: string; is_active: boolean } | null;
  data_fields: { is_sensitive: boolean }[];
};
type Version = { version_no: number; changed_at: string; changed_by: string | null; data_sets: { id: string; code: string; name: string } | null };

const VIEWS = ["all", "sensitive", "no-owner", "archived"] as const;
type View = (typeof VIEWS)[number];
const kl = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  // The queries start together with the sign-in check (fewer trips to Supabase).
  // RLS still decides what each one returns.
  const db = await createClient();
  const [me, sp, { data, error }, { data: recent }, { data: people }] = await Promise.all([
    requirePage("/inventory"),
    searchParams,
    db.from("data_sets")
      .select("id, code, name, storage_location, status, approx_records, owner:profiles!data_sets_owner_id_fkey(full_name, is_active), data_fields(is_sensitive)")
      .order("code"),
    db.from("data_set_versions").select("version_no, changed_at, changed_by, data_sets(id, code, name)").order("changed_at", { ascending: false }).limit(5),
    db.from("profiles").select("id, full_name"),
  ]);
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : "all";
  const lead = me.role === "dp_lead";

  const rows: Row[] = ((data ?? []) as unknown as DbRow[]).map((d) => ({
    id: d.id, code: d.code, name: d.name, storage: d.storage_location,
    archived: d.status === "archived", records: d.approx_records,
    owner: d.owner?.is_active ? d.owner.full_name : null,
    fields: d.data_fields.length,
    sensitiveFields: d.data_fields.filter((f) => f.is_sensitive).length,
  }));
  const active = rows.filter((r) => !r.archived);
  const n = {
    active: active.length,
    archived: rows.length - active.length,
    fields: active.reduce((a, r) => a + r.fields, 0),
    sensFields: active.reduce((a, r) => a + r.sensitiveFields, 0),
    sensitive: active.filter((r) => r.sensitiveFields > 0).length,
    noOwner: active.filter((r) => !r.owner).length,
  };
  const shown = {
    all: active,
    sensitive: active.filter((r) => r.sensitiveFields > 0),
    "no-owner": active.filter((r) => !r.owner),
    archived: rows.filter((r) => r.archived),
  }[view];

  // Folder tabs: views INSIDE the inventory (the top menu is for going elsewhere).
  const tab = (v: View, title: string, sub: string, icon: Tab["icon"], warn = false): Tab =>
    ({ href: v === "all" ? "/inventory" : `/inventory?view=${v}`, icon, title, sub, current: view === v, warn });
  const tabs: Tab[] = [
    tab("all", "All data sets", `${n.active} active`, "db"),
    tab("sensitive", "Sensitive", `${n.sensitive} set${n.sensitive === 1 ? "" : "s"}`, "lock"),
    tab("no-owner", "No owner", n.noOwner ? `${n.noOwner} need${n.noOwner === 1 ? "s" : ""} one` : "All owned", "person", n.noOwner > 0),
    tab("archived", "Archived", String(n.archived), "inbox"),
  ];

  const who = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const changes = (recent ?? []) as unknown as Version[];
  const LIST_TITLE: Record<View, [string, string]> = {
    all: ["All data sets", "In use, not archived"],
    sensitive: ["Sensitive data sets", "Have at least one sensitive field"],
    "no-owner": ["Data sets without an owner", "Choose someone to keep each one safe"],
    archived: ["Archived data sets", "Kept for the record, not offered for new reports"],
  };

  // Where the data is kept: data sets per place, most first.
  const places = [...active.reduce((m, r) => m.set(r.storage, (m.get(r.storage) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const records = active.reduce((a, r) => a + (r.records ?? 0), 0);

  return (
    <main id="main" className="dash pg inv-pg">
      <section className="dash-panel pg-8 inv-main" aria-labelledby="inv-top">
        <div className="dash-ph">
          <div><h1 id="inv-top">Data inventory</h1><p>{lead
            ? "Every set of personal data your business holds: where it is kept, why, and who looks after it. Field names only, never the data itself."
            : "Every set of personal data your business holds. The Compliance Officer keeps this list up to date; you can view it."}</p></div>
          {lead && <Link href="/inventory/new" className="dash-cta"><Icon name="plus" />New data set<Pending /></Link>}
        </div>
        {!error && (
          <dl className="hub-stats il-stats inv-stats">
            <div><dt>Active data sets</dt><dd>{n.active}</dd><small>{records.toLocaleString("en-MY")} records</small></div>
            <div className={n.sensitive ? "sens" : undefined}><dt>With sensitive data</dt><dd>{n.sensitive}</dd><small>{n.sensFields} sensitive fields</small></div>
            <div className={n.noOwner ? "warn" : undefined}><dt>Without an owner</dt><dd>{n.noOwner}</dd><small>{n.noOwner ? "choose someone" : "all looked after"}</small></div>
            <div><dt>Fields listed</dt><dd>{n.fields}</dd><small>names only</small></div>
          </dl>
        )}
        <nav className="inv-views" aria-label="Views of this page">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} scroll={false} className={`dash-pill sm${t.warn ? " warn" : ""}`} aria-current={t.current ? "page" : undefined}>{t.title}<b>{t.sub}</b></Link>
          ))}
        </nav>
        {error ? (
          <p role="alert" className="pg-quiet">The inventory could not be loaded. Please refresh the page.</p>
        ) : rows.length === 0 ? (
          <div className="inv-empty">
            <p>{lead
              ? "List the places personal data is kept every day. When a breach happens, it is reported against this list."
              : "Nothing is listed yet. The Compliance Officer adds the places personal data is kept; they will show here."}</p>
            <ul className="inv-examples" aria-label="Examples">
              <li><b>Payroll system</b><span>Salary, bank account number</span></li>
              <li><b>Staff records</b><span>IC number, home address</span></li>
              <li><b>Client list</b><span>Contact person, phone number</span></li>
            </ul>
            {lead && <Link href="/inventory/new" className="dash-cta">Add the first data set</Link>}
          </div>
        ) : (
          <InventoryList rows={shown} title={LIST_TITLE[view][0]} sub={LIST_TITLE[view][1]} />
        )}
      </section>

      <div className="pg-4 pg-col">
        <section className="dash-panel" aria-labelledby="pl-h">
          <div className="dash-ph"><div><h2 id="pl-h">Where it is kept</h2><p>{places.length} {places.length === 1 ? "place" : "places"} for {n.active} active data {n.active === 1 ? "set" : "sets"}</p></div></div>
          {places.length ? (
            <dl className="pg-bars">
              {places.slice(0, 6).map(([place, k]) => (
                <div key={place}><dt>{place}</dt><dd>{k}</dd><i aria-hidden="true"><b style={{ width: `${(k / Math.max(1, n.active)) * 100}%` }} /></i></div>
              ))}
            </dl>
          ) : <p className="pg-quiet">No places yet.</p>}
          {places.length > 6 && <p className="pg-quiet inv-more">and {places.length - 6} more</p>}
        </section>
        <section className="dash-panel" aria-labelledby="recent-h">
          <div className="dash-ph"><div><h2 id="recent-h">Recently changed</h2><p>Every save is kept as a new version</p></div></div>
          {changes.length ? (
            <div className="pg-feed">
              {changes.map((c) => c.data_sets && (
                <Link key={`${c.data_sets.id}-${c.version_no}`} href={`/inventory/${c.data_sets.id}`}>
                  <Avatar name={c.changed_by ? who.get(c.changed_by) : undefined} />
                  <span><b>{c.data_sets.code} {c.data_sets.name}</b><small>Version {c.version_no}{c.changed_by ? ` by ${who.get(c.changed_by) ?? "a former user"}` : ""} · {kl.format(new Date(c.changed_at))}</small></span>
                </Link>
              ))}
            </div>
          ) : <p className="pg-quiet">No changes yet. Each save of a data set shows here.</p>}
        </section>
      </div>
    </main>
  );
}
