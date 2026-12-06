import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// The landing page is switched off for now: the address goes straight to
// sign-in (or Home, if already signed in).
// To bring the landing back, put this file back as it was:
//   import IncidentLanding from "@/components/landing/IncidentLanding";
//   import "@fontsource-variable/manrope/wght.css";
//   import "@fontsource-variable/fraunces/wght.css";
//   import "@/components/landing/incident-landing.css";
//   export default function LandingPage() { return <IncidentLanding />; }
// (The newer space-themed landing is kept on the branch design/galaxy-unboxing.)
export default async function Start() {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  redirect(data?.claims?.sub ? "/home" : "/sign-in");
}
