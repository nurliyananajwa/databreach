import type { Metadata } from "next";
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

export default function LandingPage() {
  return <GalaxyLanding />;
}
