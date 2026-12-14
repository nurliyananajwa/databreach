import examples from "./report-examples.json";
import { INCIDENT_TYPES, type IncidentType } from "./incidents";

const stop = new Set("a an the to from in into at of my i our it is was has have with and for on data file files list records".split(" "));
function words(text: string) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => !stop.has(w)));
}

const samples = examples.map(row => ({ type: row.type, terms: words(row.text) }));
const frequency = new Map<string, number>();
for (const sample of samples) {
  for (const term of sample.terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
}

export function suggestReport(text: string, sets: { id: string; name: string }[]) {
  const terms = words(text);
  const ranked = samples.map(sample => {
    let shared = 0;
    let matches = 0;
    for (const term of sample.terms) {
      if (terms.has(term)) {
        shared += Math.log(1 + samples.length / (frequency.get(term) ?? 1));
        matches++;
      }
    }
    return { type: sample.type, score: matches >= 2 ? shared / Math.sqrt(terms.size * sample.terms.size) : 0 };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const competitor = ranked.find(row => row.type !== best.type);
  const type = best.score >= 1 && best.score > (competitor?.score ?? 0) * 1.3
    ? INCIDENT_TYPES.find(t => t === best.type) ?? null : null;
  const places = sets.map(set => {
    const name = [...words(set.name)];
    const hits = name.filter(word => terms.has(word)).length;
    return { ...set, score: hits / Math.max(1, name.length) };
  }).filter(set => set.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 2);
  return { type: type as IncidentType | null, places };
}
