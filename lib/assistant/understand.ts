import type { IncidentType } from "../incidents";
import type { Topic } from "./answers";
import { classify, prepare, type Model, type ModelFile } from "./classify";

/** Below these the assistant says it is not sure. Chosen on the training examples:
 *  above 60% it was right about 9 times in 10 (ai/report-helper/README.md). */
export const SURE = 0.6;

export type Understood = {
  /** A description of an incident, a question, or not clear which. */
  kind: "report" | "question" | "unsure";
  topic: Topic | null;
  /** The closest questions, to offer when it is not sure. */
  topics: Topic[];
  /** The breach type, only when it is sure enough. */
  type: IncidentType | null;
  /** How sure it is of the type, 0 to 1. */
  sure: number;
  /** The closest types, to offer when it is not sure. */
  types: IncidentType[];
};
export type Understand = (message: string) => Understood;

export function makeUnderstand(typeModel: Model, questionModel: Model): Understand {
  return (message) => {
    const q = classify(questionModel, message);
    const t = classify(typeModel, message);
    const kind = q[0].label === "report" ? "report" : q[0].p >= SURE ? "question" : "unsure";
    return {
      kind,
      topic: kind === "question" ? q[0].label as Topic : null,
      topics: q.filter((g) => g.label !== "report").slice(0, 3).map((g) => g.label as Topic),
      type: t[0].p >= SURE && t[0].label !== "unclear" ? t[0].label as IncidentType : null,
      sure: t[0].p,
      types: t.filter((g) => g.label !== "unclear").slice(0, 3).map((g) => g.label as IncidentType),
    };
  };
}

let ready: Promise<Understand> | null = null;

/** Loads the two models the first time they are needed (they come with the app's own files).
 *  The message itself never leaves the page. */
export function loadUnderstand(): Promise<Understand> {
  ready ??= Promise.all([import("./type-model.json"), import("./question-model.json")])
    .then(([t, q]) => makeUnderstand(prepare(t.default as unknown as ModelFile), prepare(q.default as unknown as ModelFile)))
    .catch((e) => { ready = null; throw e; });
  return ready;
}
