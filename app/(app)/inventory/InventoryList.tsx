"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/app/hub/icons";
import Avatar from "@/components/app/Avatar";

export type Row = {
  id: string; code: string; name: string; storage: string; archived: boolean;
  records: number | null; owner: string | null; fields: number; sensitiveFields: number;
};

const num = new Intl.NumberFormat("en-MY");

// The data sets of the open view (All, Sensitive, No owner, Archived) as tiles.
// Which ones come in is decided by the view; the search only narrows them.
export default function InventoryList({ rows, title, sub }: { rows: Row[]; title: string; sub: string }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const shown = t ? rows.filter((r) => `${r.code} ${r.name} ${r.storage} ${r.owner ?? ""}`.toLowerCase().includes(t)) : rows;

  return (
    <div className="inv-list">
      <div className="inv-listh">
        <div><h2 id="inv-h">{title} <span>{rows.length}</span></h2><p>{sub}</p></div>
        <label className="pg-search">
          <Icon name="search" />
          <span className="sr-only">Search data sets</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, place or owner" />
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="pg-quiet">
          {rows.length === 0 ? "Nothing here." : "No data sets match the search."}{" "}
          {q && <button type="button" className="inc-link" onClick={() => setQ("")}>Clear the search</button>}
        </p>
      ) : (
        <ul className="inv-tiles" aria-labelledby="inv-h">
          {shown.map((r) => (
            <li key={r.id} className={r.archived ? "archived" : undefined}>
              <Link href={`/inventory/${r.id}`}>
                <span className="inv-tile-h">
                  <span className={`inv-ic${r.sensitiveFields ? " sens" : ""}`}><Icon name="db" /></span>
                  <span><small>{r.code}</small><b>{r.name}</b></span>
                </span>
                <span className="inv-place">{r.storage}</span>
                <span className="inv-num"><b>{r.records === null ? "–" : num.format(r.records)}</b><small>records</small></span>
                <span className="inv-sens">
                  <small>{r.sensitiveFields ? `Sensitive fields: ${r.sensitiveFields} of ${r.fields}` : `${r.fields} ${r.fields === 1 ? "field" : "fields"}, none sensitive`}</small>
                  <i aria-hidden="true"><b style={{ width: `${r.fields ? (r.sensitiveFields / r.fields) * 100 : 0}%` }} /></i>
                </span>
                <span className="inv-owner">{r.owner ? <><Avatar name={r.owner} /><span><small>Owner</small>{r.owner}</span></> : <span className="pg-tag warn">No owner</span>}
                  {r.archived && <span className="pg-tag">Archived</span>}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
