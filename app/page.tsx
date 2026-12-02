import type { Metadata } from "next";
import { cookies } from "next/headers";
import GalaxyLanding from "@/components/landing/GalaxyLanding";
import "@fontsource-variable/manrope/wght.css";
import "@fontsource-variable/fraunces/wght.css";
import "@/components/landing/galaxy-landing.css";

export const metadata: Metadata = {
  title: "Data Breach System",
  description: "Record incidents, coordinate your team and track notification deadlines.",
  openGraph: {
    title: "Data Breach System",
    description: "A data breach. A clear next step.",
  },
};

// A visitor who has already seen the opening since their browser opened gets the
// finished page straight from the server, so nothing flashes hidden first.
// GalaxyLanding sets this session cookie the first time it plays.
export default async function LandingPage() {
  const seen = (await cookies()).get("galaxy-intro-seen")?.value === "1";
  return <GalaxyLanding introSeen={seen} />;
}
