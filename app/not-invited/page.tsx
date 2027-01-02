import "@fontsource-variable/hanken-grotesk/wght.css";
import "../sign-in/sign-in.css";
import { signOut } from "@/app/sign-in/actions";

export default function NotInvitedPage() {
  return (
    <main className="auth-page">
      <div className="auth-sky" aria-hidden="true" />
      <div className="auth-side auth-solo">
        <div className="auth-card">
        <h1>This account has no access</h1>
        <p className="auth-intro">
          Your manager has not invited this account, or it has been deactivated. Ask your manager to
          invite the Google account you signed in with.
        </p>
        <form action={signOut}>
          <button type="submit" className="auth-secondary">
            Sign out
          </button>
        </form>
        </div>
      </div>
    </main>
  );
}
