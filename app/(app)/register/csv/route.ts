import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { applyFilters, readDetails, readFilters, toCsv, type RegisterRow } from "@/lib/register";

// The breach register as a CSV file, with the filters shown on the page.
// Only the Compliance Officer and Manager may open /register (requirePage),
// and breach_register() checks the role again in the database.
export async function GET(req: Request) {
  await requirePage("/register");
  const db = await createClient();
  const [{ data, error }, detailsQ] = await Promise.all([db.rpc("breach_register"), db.rpc("register_details")]);
  const { details, failed } = readDetails(detailsQ);
  if (error || failed) return new Response("The register could not be loaded.", { status: 500 });
  const f = readFilters(Object.fromEntries(new URL(req.url).searchParams));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
  return new Response(toCsv(applyFilters((data ?? []) as RegisterRow[], f), details), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="breach-register-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
