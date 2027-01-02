import Link from "next/link";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./sign-in/sign-in.css";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="auth-page">
      <div className="auth-sky" aria-hidden="true" />
      <div className="auth-side auth-solo">
        <div className="auth-card">
          <h1>Page not found</h1>
          <p className="auth-intro">This page doesn&apos;t exist, or your role can&apos;t open it.</p>
          <Link href="/home" className="auth-secondary auth-link">Go to Home</Link>
        </div>
      </div>
    </main>
  );
}
