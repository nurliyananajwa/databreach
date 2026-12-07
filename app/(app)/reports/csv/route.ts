import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL } from "@/lib/incidents";
import { CSV_COLUMNS, csvCell, type RegisterRow } from "@/lib/register";
import { STAGES, filterText, inReport, monthLabel, readReportFilters, summarise } from "@/lib/reports";

// The report as one CSV: the type-and-stage table, incidents by month, then
// every incident in the report (the same columns as the register CSV).
export async function GET(req: Request) {
  await requirePage("/reports");
  const db = await createClient();
  const { data, error } = await db.rpc("breach_register");
  if (error) return new Response("The report could not be loaded.", { status: 500 });
  const f = readReportFilters(Object.fromEntries(new URL(req.url).searchParams));
  const rows = inReport((data ?? []) as RegisterRow[], f);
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
  const name = `incident-report-${f.from}-to-${f.to}.csv`;
  return new Response("﻿" + out.join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
