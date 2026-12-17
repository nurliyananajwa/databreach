"use client";

import { useState } from "react";
import { Message, useAction } from "@/components/app/FormAction";
import { reviewReport, updateReport } from "../report-actions";

/** Compliance Officer: change the recommendations and take a fresh copy of the data. */
export function EditReport({ id, recommendations, returned }: { id: string; recommendations: string; returned: boolean }) {
  const { state, pending, onSubmit } = useAction(updateReport);
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="report" value={id} />
      <div className="inv-field">
        <label htmlFor="recs">Recommendations</label>
        <textarea id="recs" name="recommendations" rows={6} maxLength={4000} defaultValue={recommendations} />
      </div>
      <p className="rpt-hint">Saving also copies the latest data into the report.</p>
      <button type="submit" className="hub-btn" disabled={pending}>{pending ? "Saving…" : returned ? "Save and send for approval again" : "Save changes"}</button>
      <Message state={state} />
    </form>
  );
}

/** Manager: approve, or send back with a note. */
export function ReviewReport({ id }: { id: string }) {
  const { state, pending, onSubmit } = useAction(reviewReport);
  const [back, setBack] = useState(false);
  if (state.ok) return <Message state={state} />;
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="report" value={id} />
      {back ? <>
        <div className="inv-field">
          <label htmlFor="note">What needs to change?</label>
          <textarea id="note" name="note" rows={3} maxLength={500} required minLength={5} />
        </div>
        <div className="rpt-save-btns">
          <button type="submit" name="intent" value="return" className="hub-btn" disabled={pending}>{pending ? "Sending…" : "Send back"}</button>
          <button type="button" className="hub-btn soft" onClick={() => setBack(false)}>Cancel</button>
        </div>
      </> : (
        <div className="rpt-save-btns">
          <button type="submit" name="intent" value="approve" className="hub-btn" disabled={pending}>{pending ? "Approving…" : "Approve"}</button>
          <button type="button" className="hub-btn soft" onClick={() => setBack(true)}>Send back</button>
        </div>
      )}
      <Message state={state} />
    </form>
  );
}
