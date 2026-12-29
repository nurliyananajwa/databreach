"use client";

// The "Tell me what happened" bar on the Staff Home. It opens Report a breach
// with the AI assistant (beta) and hands over what was typed in memory only
// (lib/assistant/handoff.ts): never in the address, storage or a request.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Icon from "@/components/app/hub/icons";
import { handOver } from "@/lib/assistant/handoff";

export default function AskBar() {
  const router = useRouter();
  const [text, setText] = useState("");
  return (
    <div className="ask">
      {/* The box has no name, so even without JavaScript its text cannot be submitted. */}
      <form className="ask-bar" onSubmit={(e) => { e.preventDefault(); if (text.trim()) handOver(text.trim()); router.push("/report"); }}>
        <span className="ask-ic" aria-hidden="true"><Icon name="sparkle" /></span>
        <label className="ask-l" htmlFor="ask-in">Tell the AI assistant what happened <span className="ask-beta">Beta</span></label>
        <input id="ask-in" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} autoComplete="off"
          placeholder="For example: I sent the payroll file to the wrong client" />
        <button type="submit"><Icon name="chev" /><span className="sr-only">Start the report</span></button>
      </form>
      <p className="ask-note"><span><Icon name="lock" />Stays in your browser and is not saved. Please don&apos;t type real personal data.</span> <Link href="/report">Or fill in the form yourself</Link></p>
    </div>
  );
}
