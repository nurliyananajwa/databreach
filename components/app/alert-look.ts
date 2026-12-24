import type { AlertKind } from "@/lib/incidents";
import type { IconName } from "@/components/app/hub/icons";

// How an alert looks, on the Notifications page and in the bell's preview.
// A deadline that has passed is red, one under 24 hours is amber (as on the
// incident page and Home); everything else is plain.
export const alertTone = (a: { kind: AlertKind; level: string }) => (a.kind !== "deadline" ? "" : a.level === "overdue" ? "late" : a.level === "warning" ? "warn" : "");
export const ALERT_ICON: Record<AlertKind, IconName> = {
  deadline: "clock", new_report: "alert", task: "check", approval: "stamp", returned: "pen", approved: "stamp",
  report_approval: "chart", report_approved: "chart", report_returned: "chart",
};

/** A title that says what happened, for the bell's preview ("Notice overdue",
 *  "New task"); the alert's own message goes underneath as the detail. */
export function alertTitle(a: { kind: AlertKind; level: string; message: string }) {
  switch (a.kind) {
    case "deadline": return a.level === "overdue" ? "Notice overdue" : a.level === "warning" ? "Notice due within 24 hours" : "Notice due soon";
    case "task": return /task done/i.test(a.message) ? "Task done" : "New task";
    case "new_report": return "New breach reported";
    case "approval": return "Notice waiting for approval";
    case "returned": return "Notice sent back";
    case "approved": return "Notice approved";
    case "report_approval": return "Report waiting for approval";
    case "report_approved": return "Report approved";
    case "report_returned": return "Report sent back";
  }
}
