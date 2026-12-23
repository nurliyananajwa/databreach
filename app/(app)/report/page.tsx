import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import ReportForm from "./ReportForm";
import "./report.css";

export const metadata = { title: "Report a breach | Data Breach System" };

export default async function Page() {
  const db = await createClient();
  // Names only: staff can see which data sets exist, not what is in them.
  const [me, { data }] = await Promise.all([requirePage("/report"), db.rpc("list_data_set_names")]);
  const sets = ((data ?? []) as { id: string; name: string }[]);
  const staff = me.role === "staff";
  return (
    <main id="main" className="dash pg rep-pg">
      <section className="dash-panel pg-8" aria-labelledby="rep-top">
        <div className="dash-ph">
          <div><h1 id="rep-top">Report a breach</h1><p>Describe what happened, even if you are unsure. Four short steps.</p></div>
        </div>
        <ReportForm sets={sets} followHref={staff ? "/my-reports" : "/incidents"} />
      </section>
      <div className="pg-4 pg-col rep-side">
        <section className="dash-panel" aria-labelledby="nx-h">
          <div className="dash-ph"><div><h2 id="nx-h">What happens next</h2><p>After you press Send</p></div></div>
          <ol className="rep-next">
            <li><b>1</b><span>The Compliance Officer is told straight away.</span></li>
            <li><b>2</b><span>They check which data actually left your control.</span></li>
            <li><b>3</b><span>They decide if the Commissioner must be told within 72 hours.{staff && " You can follow it in My reports."}</span></li>
          </ol>
        </section>
        <section className="dash-panel rep-calm" aria-labelledby="dw-h">
          <div className="dash-ph"><div><h2 id="dw-h">Don&apos;t wait to be sure</h2><p>A report that turns out to be nothing is fine. A late report can break the 72-hour rule.</p></div></div>
        </section>
      </div>
    </main>
  );
}
