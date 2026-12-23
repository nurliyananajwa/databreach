// Plain-English wording for audit log entries, shared by the Activity log
// card and the live pop-ups so they always say the same thing.
const WORDS: Record<string, string> = {
  organisations: "organisation setting", data_sets: "data set", data_fields: "data field", incidents: "incident",
  decisions: "decision", notifications: "notice", tasks: "task", profiles: "user", invitations: "invitation",
  assessments: "assessment", deadlines: "deadline", incident_data_sets: "linked data set", exposed_fields: "exposed field",
  reports: "saved report", alerts: "notification",
};
const ACTION: Record<string, string> = { insert: "added", update: "changed", delete: "removed" };

// "an incident" but "a user": u sounding like "you" takes "a".
const article = (s: string) => (/^(?:[aeio]|u(?!s))/i.test(s) ? "an " : "a ") + s;

// Rows the database writes by itself (the deadline engine, alerts). They are
// recorded under the person whose action started them, but that person did not
// write them, so the activity log names the system instead.
const SYSTEM_TABLES = new Set(["deadlines", "alerts"]);
export const isSystemRow = (table: string) => SYSTEM_TABLES.has(table);

// Clearer wording for the most common entries.
const SPECIAL: Record<string, string> = {
  "incidents:insert": "Reported a breach",
  "deadlines:insert": "Started a deadline clock",
  "deadlines:update": "Updated a deadline",
  "incident_data_sets:insert": "Linked a data set to an incident",
};

/** "Added a decision", "Changed a data set" */
export function describeChange(table: string, action: string) {
  const special = SPECIAL[`${table}:${action}`];
  if (special) return special;
  const verb = ACTION[action] ?? action;
  return verb.charAt(0).toUpperCase() + verb.slice(1) + " " + article(WORDS[table] ?? table);
}

/** One line per action: identical lines from the same person in the same
 *  minute (three deadline clocks for one report) are shown once, with a count. */
export function groupEntries<T extends { table_name: string; action: string; actor: string; created_at: string }>(rows: T[]) {
  const out: (T & { times: number })[] = [];
  for (const r of rows) {
    const prev = out[out.length - 1];
    if (prev && prev.actor === r.actor && prev.table_name === r.table_name && prev.action === r.action
        && Math.abs(new Date(prev.created_at).getTime() - new Date(r.created_at).getTime()) < 60_000) prev.times++;
    else out.push({ ...r, times: 1 });
  }
  return out;
}
