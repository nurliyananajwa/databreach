"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/app/hub/icons";
import DevSignIn from "./DevSignIn";

export default function SignInCards({ demoEnabled, title, children }: { demoEnabled: boolean; title: string; children: ReactNode }) {
  const [demo, setDemo] = useState(false);
  const switched = useRef(false);
  const emailHeading = useRef<HTMLHeadingElement>(null);
  const demoHeading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (switched.current) (demo ? demoHeading : emailHeading).current?.focus({ preventScroll: true });
  }, [demo]);

  function switchCard(showDemo: boolean) {
    switched.current = true;
    setDemo(showDemo);
  }

  return (
    <div className="auth-deck" data-mode={demo ? "demo" : "email"}>
      <section className="auth-card auth-email-card" inert={demo} aria-hidden={demo} aria-labelledby="email-title">
        <div className="auth-mark"><Icon name="shield" /></div>
        <h1 id="email-title" tabIndex={-1} ref={emailHeading}>{title}</h1>
        <p className="auth-intro">Data Breach System</p>
        {children}
        {demoEnabled && <button className="auth-switch" onClick={() => switchCard(true)}>Use a demo account <span aria-hidden="true">→</span></button>}
      </section>
      {demoEnabled && (
        <section className="auth-card auth-demo-card" inert={!demo} aria-hidden={!demo} aria-labelledby="demo-title">
          <div className="auth-mark"><Icon name="users" /></div>
          <h1 id="demo-title" tabIndex={-1} ref={demoHeading}>Demo access</h1>
          <p className="auth-intro">Choose a role to explore the tracker.</p>
          <DevSignIn />
          <button className="auth-switch" onClick={() => switchCard(false)}><span aria-hidden="true">←</span> Back to email sign-in</button>
        </section>
      )}
    </div>
  );
}
