import Link from "next/link";
import { requireRole, titleFor } from "@/lib/auth";
import DataSetEditor from "../DataSetEditor";
import { activePeople } from "../people";

export const generateMetadata = titleFor("/inventory/new", "New data set");

export default async function Page() {
  const [, people] = await Promise.all([requireRole("dp_lead"), activePeople()]);
  return (
    <main id="main" className="dash pg">
      <section className="dash-panel pg-8" aria-labelledby="new-top">
        <p className="pg-crumb"><Link href="/inventory">Data inventory</Link> / <span>New</span></p>
        <div className="dash-ph"><div><h1 id="new-top">New data set</h1><p>Describe one place where personal data is kept, then list its fields. You can change everything later.</p></div></div>
        <div className="inv-main">
          <DataSetEditor people={people} values={{ name: "", storage_location: "", access: "", purpose: "", retention: "", owner: "", processor: "", records: "", fields: [] }} />
        </div>
      </section>
      <div className="pg-4 pg-col">
        <section className="dash-panel" aria-labelledby="tip-h">
          <div className="dash-ph"><div><h2 id="tip-h">What to list</h2><p>One data set is one place where personal data is kept every day.</p></div></div>
          <ul className="pg-ticks">
            <li>Field names only, never the data itself.</li>
            <li>Mark a field sensitive if it is about health, religion or criminal records.</li>
            <li>Give it an owner who looks after it.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
