import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { applyFilters, readFilters, toCsv, type RegisterRow } from "@/lib/register";

// The breach register as a CSV file, with the filters shown on the page.
// Only the Compliance Officer and Manager may open /register (requirePage),
// and breach_register() checks the role again in the database.
export async function GET(req: Request) {
  await requirePage("/register");
  const db = await createClient();
  const { data, error } = await db.rpc("breach_register");
  if (error) return new Response("The register could not be loaded.", { status: 500 });
  const f = readFilters(Object.fromEntries(new URL(req.url).searchParams));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
  return new Response(toCsv(applyFilters((data ?? []) as RegisterRow[], f)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="breach-register-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
