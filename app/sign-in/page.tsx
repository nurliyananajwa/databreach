import Sky from "@/components/app/Sky";
import { devLoginEnabled, googleEnabled } from "@/lib/dev-login";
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
  return (
    <main className="auth-page">
      <div className="auth-aurora" aria-hidden="true"><i /><i /></div>
      <Sky />
      <SignInCards demoEnabled={demo}>
        {error && ERRORS[error] && <p role="alert" className="auth-error">{ERRORS[error]}</p>}
        <EmailSignIn />
        {google && <form action={googleSignIn}><button className="auth-secondary">Continue with Google</button></form>}
      </SignInCards>
    </main>
  );
}
