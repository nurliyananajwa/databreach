import Icon from "@/components/app/hub/icons";
import { devLoginEnabled, emailPasswordEnabled, googleEnabled } from "@/lib/dev-login";
import { googleSignIn } from "./actions";
import EmailSignIn from "./EmailSignIn";
import SignInCards from "./SignInCards";
import "@fontsource-variable/manrope/wght.css";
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
      {/* What the system is for, shown beside the form: the three PDPA time limits. */}
      <aside className="auth-show" aria-label="What this system tracks">
        <p className="auth-show-k">Personal data breach response</p>
        <h2>Every breach, every deadline, in one place.</h2>
        <div className="auth-dots" aria-hidden="true">{Array.from({ length: 72 }, (_, n) => <i key={n} className={n < 30 ? "on" : undefined} />)}</div>
        <p className="auth-dots-cap">The 72-hour clock starts when the business becomes aware.</p>
        <ol className="auth-rules">
          <li><span className="run"><Icon name="clock" /></span><b>72 hours</b><small>Notify the Commissioner</small></li>
          <li><span className="seven"><Icon name="users" /></span><b>7 days</b><small>Tell the people affected, if harm is likely</small></li>
          <li><span className="thirty"><Icon name="mail" /></span><b>30 days</b><small>Send any further information</small></li>
        </ol>
      </aside>
      </div>
    </main>
  );
}
