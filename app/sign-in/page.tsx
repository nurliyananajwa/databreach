import Icon from "@/components/app/hub/icons";
import ClockRing from "@/components/app/hub/ClockRing";
import { devLoginEnabled, emailPasswordEnabled, googleEnabled } from "@/lib/dev-login";
import { googleSignIn } from "./actions";
import EmailSignIn from "./EmailSignIn";
import SignInCards from "./SignInCards";
import "@fontsource-variable/outfit/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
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
      <div className="auth-shell">
      <div className="auth-side">
      <SignInCards demoEnabled={demo} title={email ? "Sign in with email" : "Sign in"}>
        {error && ERRORS[error] && <p role="alert" className="auth-error">{ERRORS[error]}</p>}
        {google && <form action={googleSignIn}><button className={email ? "auth-secondary" : "auth-submit"}>Continue with Google</button></form>}
        {google && email && <p className="auth-or"><span>or</span></p>}
        {email && <EmailSignIn />}
        {!google && !email && <p role="status" className="auth-help-text">Sign-in is not switched on yet. Please contact your manager.</p>}
      </SignInCards>
      </div>
      {/* What the system is for, beside the form: the clock and the three PDPA time limits. */}
      <aside className="auth-show" aria-label="What this system tracks">
        <p className="auth-show-k"><Icon name="shield" />Data Breach System</p>
        <h2>Every breach, every deadline, in one place.</h2>
        <div className="auth-clock">
          <ClockRing used={0} tone="idle" big="72 h" small="the legal limit" label="72 hours to tell the Commissioner" size={150} />
          <p className="auth-clock-t">The 72 hours count from when the business found out, so a quick report gives the most time.</p>
        </div>
        <dl className="auth-rules">
          <div className="a"><dt><span>72 h</span>The Commissioner</dt><dd>From when the business becomes aware</dd></div>
          <div className="b"><dt><span>7 days</span>The people affected</dt><dd>If the breach is likely to cause them harm</dd></div>
          <div className="c"><dt><span>30 days</span>Further information</dt><dd>Anything not known at first</dd></div>
        </dl>
        <p className="auth-show-foot">Report a breach straight away, even if you are not sure. The clock starts when the business finds out, not when you sign in.</p>
      </aside>
      </div>
    </main>
  );
}
