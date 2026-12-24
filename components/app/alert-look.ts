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
