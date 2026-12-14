"use client";

import { useActionState, useState } from "react";
import Icon from "@/components/app/hub/icons";
import { emailSignIn, type SignInState } from "./actions";

export default function EmailSignIn() {
  const [state, action, pending] = useActionState<SignInState, FormData>(emailSignIn, {});
  const [visible, setVisible] = useState(false);
  return (
    <form action={action} className="auth-form" aria-busy={pending}>
      <label htmlFor="login-email">Email address</label>
      <div className="auth-input">
        <Icon name="mail" />
        <input id="login-email" name="email" type="email" autoComplete="username" placeholder="you@company.com" required />
      </div>
      <label htmlFor="login-password">Password</label>
      <div className="auth-input">
        <Icon name="lock" />
        <input id="login-password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required />
        <button type="button" className="auth-reveal" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      <details className="auth-help">
        <summary>Forgot password?</summary>
        <p>Contact your workspace manager for help recovering access.</p>
      </details>
      {state.error && <p role="alert" className="auth-error">{state.error}</p>}
      <button type="submit" className="auth-submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
