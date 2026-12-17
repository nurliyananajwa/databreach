import examples from "./report-examples.json";
import { INCIDENT_TYPES, type IncidentType } from "./incidents";

// Words that carry no meaning for matching.
const STOP = new Set("a an the to from in into at of my i our it is was were has have had with and for on by we us me this that there their they staff office company".split(" "));
// Words every data set name or report contains, so they must not decide a match alone.
const GENERIC = new Set("data database databases record records list lists file files system systems register information details info set sets".split(" "));
// A few spelling variants and Malay forms that mean the same thing.
const SAME: Record<string, string> = {
  stole: "stolen", steal: "stolen", stealing: "stolen", theft: "stolen", thief: "stolen", curi: "stolen", dicuri: "stolen", tercuri: "stolen", kecurian: "stolen", ragut: "stolen",
  terhilang: "lost", hilang: "lost", kehilangan: "lost", misplaced: "lost", missing: "lost",
  hacked: "hack", hacker: "hack", hackers: "hack", hacking: "hack", godam: "hack", digodam: "hack", dihack: "hack",
  tersalah: "wrong", salah: "wrong", silap: "wrong", tersilap: "wrong", mistake: "wrong", mistakenly: "wrong",
  hantar: "sent", send: "sent", sending: "sent", emel: "email", emailed: "email", emails: "email", mail: "email", mailed: "email",
  dedah: "public", terdedah: "public", didedahkan: "public", umum: "public", publicly: "public", published: "public", publish: "public", terbuka: "public",
  ransom: "ransomware", encrypted: "ransomware", locked: "ransomware", dikunci: "ransomware", virus: "malware", trojan: "malware", spyware: "malware", keylogger: "malware",
  pekerja: "employee", kakitangan: "employee", employees: "employee", worker: "employee", workers: "employee",
  copied: "copy", copying: "copy", copies: "copy", sold: "sell", selling: "sell", sells: "sell",
  deliberately: "intentional", intentionally: "intentional", purposeful: "intentional",
  muat: "upload", uploaded: "upload", naik: "upload",
};
function stem(w: string) {
  if (SAME[w]) return SAME[w];
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return SAME[w] ?? w;
}
function words(text: string, dropGeneric = false) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => !STOP.has(w)).map(stem).filter(w => !(dropGeneric && GENERIC.has(w))));
}

// Data-set matching has a different purpose from category matching. Preserve
// people words here (staff/employee), and require every distinctive name term.
// A mention of the wrong client alone must not imply their contact list.
const DATA_ALIASES: Record<string, string> = {
  staff: "employee", employees: "employee", personnel: "employee", workers: "employee", worker: "employee",
  pekerja: "employee", kakitangan: "employee", rekod: "record", records: "record",
  details: "record", information: "record", data: "record", databases: "database",
  lists: "list", files: "file", systems: "system", contacts: "contact",
  salaries: "payroll", salary: "payroll", wages: "payroll", wage: "payroll", gaji: "payroll",
  clients: "client", customers: "customer", pelanggan: "customer", patients: "patient",
};
const DATA_GENERIC = new Set(["record", "list", "file", "system", "database", "set", "register", "info"]);
const PEOPLE_TERMS = new Set(["employee", "client", "customer", "patient", "student", "member", "applicant"]);
function dataWords(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .map(w => DATA_ALIASES[w] ?? w)
    .filter(w => !STOP.has(w) || w === "employee");
}
function matchingDataSets(text: string, sets: { id: string; name: string }[]) {
  const tokens = dataWords(text);
  const terms = new Set(tokens);
  return sets.map(set => {
    const name = [...new Set(dataWords(set.name).filter(w => !DATA_GENERIC.has(w)))];
    if (!name.length || !name.every(w => terms.has(w))) return { ...set, score: 0 };
    // A people group by itself is not a data set: "staff member" and "wrong
    // client" are not evidence. Require a nearby record/list/file qualifier.
    if (name.length === 1 && PEOPLE_TERMS.has(name[0])) {
      const recordMention = tokens.some((word, i) => word === name[0] &&
        [tokens[i - 1], tokens[i + 1]].some(w => DATA_GENERIC.has(w)));
      if (!recordMention) return { ...set, score: 0 };
    }
    return { ...set, score: name.length };
  }).filter(set => set.score > 0).sort((a, b) => b.score - a.score).slice(0, 2)
    .map(({ id, name }) => ({ id, name }));
}

const samples = examples.map(row => ({ type: row.type, terms: words(row.text, true) }));
const frequency = new Map<string, number>();
for (const sample of samples) for (const term of sample.terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);

// A word that nearly always comes with one breach type ("ransomware", "stolen").
const owners = new Map<string, Map<string, number>>();
for (const sample of samples) for (const term of sample.terms) {
  const m = owners.get(term) ?? new Map<string, number>(); m.set(sample.type, (m.get(sample.type) ?? 0) + 1); owners.set(term, m);
}
const keywords = new Map<string, string>();
for (const [term, m] of owners) {
  const total = [...m.values()].reduce((a, b) => a + b, 0); const [type, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  if (total >= 3 && n / total >= 0.9 && type !== "other") keywords.set(term, type);
}

export type Suggestion = { type: IncidentType | null; places: { id: string; name: string }[]; tooShort: boolean };

/** Suggests a breach type and data sets by matching the words with example reports.
 *  It never decides: a person reviews and applies the suggestion. */
export function suggestReport(text: string, sets: { id: string; name: string }[]): Suggestion {
  const terms = words(text, true);
  if (terms.size < 3) return { type: null, places: [], tooShort: true };
  const ranked = samples.map(sample => {
    let shared = 0, matches = 0;
    for (const term of sample.terms) {
      if (terms.has(term)) { shared += Math.log(1 + samples.length / (frequency.get(term) ?? 1)); matches++; }
    }
    return { type: sample.type, score: matches >= 2 ? shared / Math.sqrt(terms.size * sample.terms.size) : 0 };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const competitor = ranked.find(row => row.type !== best.type);
  let pick: string | null = best.score >= 1 && best.score > (competitor?.score ?? 0) * 1.3 ? best.type : null;
  if (!pick) {
    // No close example: fall back to a word that points to exactly one type.
    const found = new Set([...terms].map(t => keywords.get(t)).filter(Boolean) as string[]);
    if (found.size === 1) pick = [...found][0];
  }
  // Stolen credentials can otherwise look like a stolen-device incident. Only
  // use this explicit access cue when the report has no confident sample match.
  if (!pick && terms.has("hack") &&
      (terms.has("credential") || terms.has("access") || terms.has("account")) &&
      !terms.has("ransomware") && !terms.has("malware") &&
      !/\b(?:not|never|no)\s+(?:been\s+)?hack(?:ed|ing|er)?\b/i.test(text)) {
    pick = "unauthorised_access";
  }
  const type = INCIDENT_TYPES.find(t => t === pick) ?? null;
  const places = matchingDataSets(text, sets);
  return { type: type as IncidentType | null, places, tooShort: false };
}
