// The report CSV and the on-screen report share the same filters and summaries.
import { STATUS_LABEL } from "./incidents";
import { CSV_COLUMNS, csvCell, type RegisterRow } from "./register";
import { STAGES, filterText, inReport, monthLabel, summarise, type ReportFilters } from "./reports";

export function reportCsv(allRows: RegisterRow[], f: ReportFilters) {
  const rows = inReport(allRows, f);
  const s = summarise(rows, f);
  const line = (cells: (string | number)[]) => cells.map((c) => csvCell(String(c))).join(",");
  const out = [
    line(["Incident report", filterText(f)]), "",
    line(["Type", ...STAGES.map((st) => STATUS_LABEL[st]), "Total"]),
    ...s.matrix.map((r) => line([r.label, ...r.cells, r.cells.reduce((a, b) => a + b, 0)])),
    line(["Total", ...s.byStage.map((x) => x.n), s.total]), "",
    line(["Month", "Incidents"]),
    ...s.months.map((m, i) => line([monthLabel(m, true), s.byMonth[i]])), "",
    line(CSV_COLUMNS.map(([h]) => h)),
    ...rows.map((r) => line(CSV_COLUMNS.map(([, get]) => get(r)))),
  ];
  return "\uFEFF" + out.join("\r\n") + "\r\n";
}
