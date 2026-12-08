"use client";

import { useState } from "react";
import { Message, useAction } from "@/components/app/FormAction";
import type { ReportFilters } from "@/lib/reports";
import { prepareReport } from "./report-actions";

/** Compliance Officer: freeze this view as a report and send it to the Manager. */
export default function SaveReport({ filters, showing }: { filters: ReportFilters; showing: string }) {
  const { state, pending, onSubmit } = useAction(prepareReport);
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="hub-btn" onClick={() => setOpen(true)}>Save as a report</button>;
  return (
    <form onSubmit={onSubmit} className="rpt-save">
      {(["from", "to", "type", "stage"] as const).map((k) => <input key={k} type="hidden" name={k} value={filters[k]} />)}
      <p className="rpt-save-for">For <b>{showing}</b>. The data is copied as it is now, so the report does not change later.</p>
      <div className="inv-field">
        <label htmlFor="recs">Recommendations</label>
        <textarea id="recs" name="recommendations" rows={4} maxLength={4000} placeholder="One per line, e.g. Check the recipient before payroll files are emailed." />
      </div>
      <div className="rpt-save-btns">
        <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : "Save and send for approval"}</button>
        <button type="button" className="hub-btn soft" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <Message state={state} />
    </form>
  );
}
