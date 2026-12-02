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

// Runs before the page paints: a visitor who already saw it since the browser opened, a
// reduced-motion user or a direct link to a section skips the opening, so the
// content never flashes hidden first. GalaxyLanding makes the same check after
// it loads; a replay (data-replay) is allowed to run again.
const skipOpening = `try{if(document.cookie.split("; ").indexOf("galaxy-intro-seen=1")>-1||matchMedia("(prefers-reduced-motion: reduce)").matches||location.hash){var s=document.createElement("style");s.textContent=".galaxy-landing:not([data-replay]) .galaxy-unbox{display:none!important}.galaxy-landing:not([data-replay]) :is([data-fly],[data-late]),.galaxy-landing:not([data-replay]) .galaxy-scene::before{animation:none!important}";document.head.appendChild(s)}}catch(e){}`;

export default function LandingPage() {
  return <>
    <script dangerouslySetInnerHTML={{ __html: skipOpening }} />
    <GalaxyLanding />
  </>;
}
