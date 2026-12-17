"use client";

import { useActionState } from "react";
import { devSignIn, type SignInState } from "./actions";
import { ROLE_LABEL } from "@/lib/roles";

export default function DevSignIn() {
  const [state, action, pending] = useActionState<SignInState, FormData>(devSignIn, {});
  return (
    <form action={action} className="auth-form" aria-busy={pending}>
      <label htmlFor="demo-role">Demo account</label>
      <select id="demo-role" name="role" required defaultValue="" disabled={pending}>
        <option value="" disabled>Choose your role</option>
        <option value="staff">{ROLE_LABEL.staff} · Siti</option>
        <option value="dp_lead">{ROLE_LABEL.dp_lead} · Farid</option>
        <option value="manager">{ROLE_LABEL.manager} · Najwa</option>
      </select>
      {state.error && <p role="alert" className="auth-error">{state.error}</p>}
      <button type="submit" className="auth-submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
