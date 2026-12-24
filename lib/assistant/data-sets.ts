// Words that carry no meaning for matching.
const STOP = new Set("a an the to from in into at of my i our it is was were has have had with and for on by we us me this that there their they staff office company".split(" "));

// People words are kept (staff/employee), and every distinctive word of a name is required.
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
/** Data sets whose name is mentioned in the text (at most two). Plain word matching, not the AI. */
export function matchingDataSets(text: string, sets: { id: string; name: string }[]) {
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
