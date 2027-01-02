"use client";

import { useActionState, useState } from "react";
import { EMPTY_DRAFT, type Draft } from "@/lib/assistant/conversation";
import { reportBreach, type ReportState } from "./actions";
import Assistant from "./Assistant";
import ReportForm from "./ReportForm";

/** The report form, and for Staff the AI assistant beside it. Both work on the same
 *  answers: the assistant fills the form in, the person checks it and sends it. */
export default function ReportDesk({ sets, followHref, assistant, children }: {
  sets: { id: string; name: string }[]; followHref: string; assistant: boolean; children: React.ReactNode;
}) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportBreach, {});
  const [f, setF] = useState<Draft>(EMPTY_DRAFT);
  const [seen, setSeen] = useState<string | null>(null); // the last sent report the person moved on from
  const sent = state.sent && state.sent.id !== seen ? state.sent : null;
  const another = () => { setSeen(state.sent?.id ?? null); setF(EMPTY_DRAFT); };

  const top = (
    <div className="pg-top">
      <div><h1 id="rep-top">Report a breach</h1><p>{assistant ? "Report it now, even if you're not sure. Tell the assistant, or fill in the form yourself." : "Describe what happened, even if you are unsure. Four short steps."}</p></div>
    </div>
  );
  const form = (
    <section className={`dash-panel ${assistant ? "" : "pg-8"}`} aria-labelledby="rep-top">
      <ReportForm sets={sets} followHref={followHref} f={f} setF={setF} state={state} action={action} pending={pending} sent={sent} onAnother={another} />
    </section>
  );
  if (!assistant) {
    return (
      <main id="main" className="dash pg rep-pg">
        {top}
        {form}
        <div className="pg-4 pg-col rep-side">{children}</div>
      </main>
    );
  }
  return (
    <main id="main" className="dash pg rep-pg has-chat">
      {top}
      <div className="pg-7 pg-col">{form}</div>
      {/* A sent report ends the chat: a new one starts empty. */}
      <div className="pg-5 pg-col rep-help">
        <Assistant key={seen ?? "first"} sets={sets} form={f} onFill={(part) => setF((now) => ({ ...now, ...part }))} closed={Boolean(sent)} />
        {children}
      </div>
    </main>
  );
}
