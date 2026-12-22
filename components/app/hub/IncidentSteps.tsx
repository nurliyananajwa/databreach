"use client";

import { useState } from "react";
import { BREACH_STEPS } from "@/lib/steps";

const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

// What happens in each of the four steps of a breach response (names from lib/steps).
const STEPS = [
  {
    name: BREACH_STEPS[0].short,
    what: "Find what was exposed: link the incident to the data sets in your inventory, then confirm which fields actually left your control.",
    who: "Staff report it; the Compliance Officer confirms",
    system: "Starts the 72-hour clock from the moment the business became aware.",
  },
  {
    name: BREACH_STEPS[1].short,
    what: "Six checks: more than 1,000 people, sensitive data, financial data, risk of identity fraud, plus two questions that need judgement.",
    who: "Compliance Officer",
    system: "Suggests whether to notify and explains why. A person decides and gives a reason.",
  },
  {
    name: BREACH_STEPS[2].short,
    what: "Agree or disagree with the suggestion and give a reason. The decision goes into the breach register, where nobody can edit history.",
    who: "Compliance Officer",
    system: "Sets the deadlines the decision needs, and reopens them if the facts change later.",
  },
  {
    name: BREACH_STEPS[3].short,
    what: "Draft the notice to the Commissioner, and to the people affected if harm is likely. The Manager approves, then it is recorded as sent.",
    who: "Compliance Officer drafts, Manager approves",
    system: "Fills in the draft from what is already known. It never sends anything itself.",
  },
] as const;

// The four steps, each one clickable to explain itself. With an incident,
// shows its progress and the date each step was done; without one, it is a
// short guide to how every breach is handled.
export default function IncidentSteps({ at, dates, noNotice = false }: { at: number | null; dates?: (string | null)[]; noNotice?: boolean }) {
  // All four done: no step is picked, and the panel says nothing is left.
  const done = at !== null && at >= 4;
  const [open, setOpen] = useState<number | null>(done ? null : Math.min(3, at ?? 0));
  const step = open === null ? null : STEPS[open];

  return (
    <div className="hub-steps2">
      <div className="hub-timeline" role="tablist" aria-label="The four steps of a breach response">
        {STEPS.map((s, i) => {
          const state = at === null ? "guide" : i < at ? "done" : i === at ? "now" : "next";
          const when = dates?.[i];
          return (
            <button
              key={s.name}
              type="button"
              role="tab"
              id={`step-tab-${i}`}
              aria-selected={open === i}
              tabIndex={open === null ? 0 : undefined}
              aria-controls="step-panel"
              data-state={state}
              onClick={() => setOpen(i)}
            >
              <i aria-hidden="true" />
              <b>{i + 1}. {s.name}</b>
              {at !== null && <small>{i === 3 && noNotice ? "Not needed" : when ? day.format(new Date(when)) : i < at ? "Done" : i === at ? "In progress" : "Not yet"}</small>}
            </button>
          );
        })}
      </div>
      {step === null ? (
        <div id="step-panel" className="hub-step-panel done">
          <p><b>Nothing left to do on the four steps.</b> {noNotice ? "The decision says nobody needs to be told." : "Everyone who had to be told has been told."} Any follow-up tasks are on the incident page. Click a step to see what happened in it.</p>
        </div>
      ) : (
      <div id="step-panel" role="tabpanel" aria-labelledby={`step-tab-${open}`} className="hub-step-panel" key={open}>
        <p>{step.what}</p>
        <dl>
          <div><dt>Who</dt><dd>{step.who}</dd></div>
          <div><dt>The system</dt><dd>{step.system}</dd></div>
        </dl>
      </div>
      )}
    </div>
  );
}
