import "./print.css";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UUID } from "@/lib/action-state";
import type { SavedReport, Snapshot } from "@/lib/saved-reports";
import ReportDocument from "./ReportDocument";
import PrintNow from "./PrintNow";

export const metadata = { title: "Personal Data Breach Report · Data Breach System" };

// The printable report (no app frame). The browser's print dialog saves it as a PDF.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = await createClient();
  const [, repQ] = await Promise.all([requirePage("/reports"), db.from("reports").select("*").eq("id", id).maybeSingle()]);
  if (!repQ.data) notFound();
  const rep = repQ.data as SavedReport & { snapshot: Snapshot };
  const { data: people } = await db.from("profiles").select("id, full_name, role").in("id", [rep.prepared_by, rep.approved_by].filter(Boolean) as string[]);
  const person = (pid: string | null) => people?.find((p) => p.id === pid);
  const approved = rep.status === "approved";
  // page margin text: the reference changes per report, so it is written here
  const margins = `@media print { @page { @top-right { content: "CONFIDENTIAL"; font: bold 8px Arial; letter-spacing: .1em; }
    @bottom-left { content: "${rep.ref_no} · Personal Data Breach Report${approved ? "" : " · DRAFT, NOT APPROVED"}"; font: 8px Arial; color: #555; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px Arial; color: #555; } }
    @page :first { @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } } }`;
  return (
    <main className="prt prt-page">
      <style>{margins}</style>
      <PrintNow />
      <ReportDocument rep={rep} prep={person(rep.prepared_by)} appr={person(rep.approved_by)} />
    </main>
  );
}
