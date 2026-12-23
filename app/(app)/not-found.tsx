import Link from "next/link";
import Icon from "@/components/app/hub/icons";

export const metadata = { title: "Page not found | Data Breach System" };

// Shown for a wrong address, and for pages your role cannot open (on purpose
// the same message, so it does not reveal that the page exists).
export default function NotFound() {
  return (
    <main id="main" className="dash pg">
      <section className="dash-panel pg-12 nf-panel" aria-labelledby="nf-h">
        <div className="sh-empty">
          <Icon name="search" />
          <h1 id="nf-h">Page not found</h1>
          <p>This page does not exist, or it is not part of your role. Check the address, or use the menu to go somewhere else.</p>
          <Link href="/home" className="dash-cta">Go to Home</Link>
        </div>
      </section>
    </main>
  );
}
