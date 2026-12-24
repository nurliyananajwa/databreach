// Runs the trained NLP models in the browser. Training is in Python (ai/report-helper);
// this file repeats the same steps with the numbers that training wrote to
// type-model.json and question-model.json. scripts/test-unit.cjs checks that both agree.

type Part = { kind: "word" | "char"; terms: string[]; idf: number[]; weights: number[] };
export type ModelFile = { labels: string[]; temperature: number; bias: number[]; parts: Part[] };
export type Model = ModelFile & { index: Map<string, number>[] };
export type Guess = { label: string; p: number };

export function prepare(file: ModelFile): Model {
  return { ...file, index: file.parts.map((part) => new Map(part.terms.map((t, i) => [t, i]))) };
}

const clean = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\u2018\u2019]/g, "'");

/** Whole words, or groups of 3 to 5 letters inside each word (with a space at both ends). */
function pieces(kind: Part["kind"], text: string): string[] {
  if (kind === "word") return text.match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const letters = [...` ${word} `];
    for (let n = 3; n <= 5; n++) {
      if (letters.length <= n) { out.push(letters.join("")); break; }
      for (let i = 0; i + n <= letters.length; i++) out.push(letters.slice(i, i + n).join(""));
    }
  }
  return out;
}

/** Every label with how likely it is (0 to 1), the most likely first. */
export function classify(model: Model, message: string): Guess[] {
  const text = clean(message);
  const scores = [...model.bias];
  model.parts.forEach((part, k) => {
    const counts = new Map<number, number>();
    for (const piece of pieces(part.kind, text)) {
      const i = model.index[k].get(piece);
      if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    // TF-IDF: how often a piece is used here, times how rare it is in the examples.
    const values = [...counts].map(([i, n]) => [i, (1 + Math.log(n)) * part.idf[i]] as const);
    const length = Math.hypot(...values.map(([, v]) => v)) || 1;
    for (const [i, v] of values) {
      for (let c = 0; c < scores.length; c++) scores[c] += (v / length) * part.weights[i * scores.length + c] / 100;
    }
  });
  const top = Math.max(...scores);
  const e = scores.map((s) => Math.exp((s - top) / model.temperature));
  const sum = e.reduce((a, b) => a + b, 0);
  return model.labels.map((label, c) => ({ label, p: e[c] / sum })).sort((a, b) => b.p - a.p);
}
