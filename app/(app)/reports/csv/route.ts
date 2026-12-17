import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { type RegisterRow } from "@/lib/register";
import { readReportFilters } from "@/lib/reports";
import { reportCsv } from "@/lib/report-csv";

// The report as one CSV: the type-and-stage table, incidents by month, then
// every incident in the report (the same columns as the register CSV).
export async function GET(req: Request) {
  await requirePage("/reports");
  const db = await createClient();
  const { data, error } = await db.rpc("breach_register");
  if (error) return new Response("The report could not be loaded.", { status: 500 });
  const f = readReportFilters(Object.fromEntries(new URL(req.url).searchParams));
  const name = `incident-report-${f.from}-to-${f.to}.csv`;
  return new Response(reportCsv((data ?? []) as RegisterRow[], f), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
