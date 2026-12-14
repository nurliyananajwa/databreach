import Sky from "@/components/app/Sky";
import { devLoginEnabled, emailPasswordEnabled, googleEnabled } from "@/lib/dev-login";
import { googleSignIn } from "./actions";
import EmailSignIn from "./EmailSignIn";
import SignInCards from "./SignInCards";
import "@fontsource-variable/geist/wght.css";
import "@/components/app/radar-scene.css";
import "./sign-in.css";

const ERRORS: Record<string, string> = {
  google: "Google sign-in did not finish. Please try again.",
  "google-off": "Your organisation's Google sign-in is unavailable.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const google = googleEnabled();
  const demo = devLoginEnabled();
  const email = emailPasswordEnabled();
  return (
    <main className="auth-page">
      <div className="auth-aurora" aria-hidden="true"><i /><i /></div>
      <Sky />
      <SignInCards demoEnabled={demo} title={email ? "Sign in with email" : "Sign in"}>
        {error && ERRORS[error] && <p role="alert" className="auth-error">{ERRORS[error]}</p>}
        {google && <form action={googleSignIn}><button className={email ? "auth-secondary" : "auth-submit"}>Continue with Google</button></form>}
        {google && email && <p className="auth-or"><span>or</span></p>}
        {email && <EmailSignIn />}
        {!google && !email && <p role="status" className="auth-help-text">Sign-in is not switched on yet. Please contact your manager.</p>}
      </SignInCards>
    </main>
  );
}
