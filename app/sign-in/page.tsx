import type { Metadata } from "next";
import Link from "next/link";
import { devLoginEnabled, googleEnabled } from "@/lib/dev-login";
import { googleSignIn } from "./actions";
import DevSignIn from "./DevSignIn";
import "@fontsource-variable/manrope/wght.css";
import "@fontsource-variable/inter-tight/wght.css";
import "./sign-in.css";

export const metadata: Metadata = {
  title: "Sign in | Data Breach System",
};

const ERRORS: Record<string, string> = {
  google: "Google sign-in did not finish. Please try again.",
  "google-off": "Your organisation's Google sign-in is not available yet.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const google = googleEnabled();
  const dev = devLoginEnabled();
  const message = error ? ERRORS[error] : undefined;

  return (
    <main className="pdpa-auth">
      <div className="pa-stars" aria-hidden="true" />
      <div className="pa-shell">
        <header className="pa-header">
          <Link href="/" className="pa-brand">
            <img src="/logo-mark.svg" alt="" width={40} height={46} />
            <span>Data Breach System</span>
          </Link>
        </header>
        <div className="pa-layout">
          <div className="pa-scene" aria-hidden="true">
            <div className="pa-orbit pa-orbit-near" />
            <div className="pa-orbit pa-orbit-far" />
          </div>

          <section className="pa-panel" aria-labelledby="pa-sign-in">
            <div className="pa-emblem" aria-hidden="true"><span /></div>
            <h1 id="pa-sign-in">Sign in</h1>
            <p className="pa-description">Use the Google account your manager invited.</p>

            {typeof message === "string" && <p role="alert" className="pa-error">{message}</p>}
            <form action={googleSignIn} className="pa-google-form">
              <button type="submit" disabled={!google} className="pa-google-button">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.04H12v3.86h5.38a4.6 4.6 0 0 1-1.99 3v2.5h3.23c1.89-1.74 2.98-4.3 2.98-7.32Z"/>
                  <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.45l-3.23-2.5c-.9.6-2.04.96-3.39.96-2.6 0-4.8-1.76-5.59-4.12H3.08v2.58A10 10 0 0 0 12 22Z"/>
                  <path fill="#FBBC05" d="M6.41 13.89A6 6 0 0 1 6.1 12c0-.66.11-1.29.31-1.89V7.53H3.08A10 10 0 0 0 2 12c0 1.61.39 3.13 1.08 4.47l3.33-2.58Z"/>
                  <path fill="#EA4335" d="M12 5.99c1.47 0 2.79.51 3.82 1.51l2.87-2.87C16.96 3.02 14.7 2 12 2a10 10 0 0 0-8.92 5.53l3.33 2.58C7.2 7.75 9.4 5.99 12 5.99Z"/>
                </svg>
                <span>Sign in with Google</span>
              </button>
            </form>
            {!google && (
              <p className="pa-availability" role="status">
                Google sign-in is not available yet.
                {!dev && <> Please contact your manager for access.</>}
              </p>
            )}
            {dev && <details className="pa-dev-access"><summary>Development access</summary><DevSignIn /></details>}
            <Link href="/" className="pa-return">Back to home</Link>
          </section>
        </div>
      </div>
    </main>
  );
}
