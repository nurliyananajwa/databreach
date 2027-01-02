"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/app/hub/icons";
import { HELLO, NEW_CHAT, hidePersonalData, reply, type Bot, type Chat, type Draft, type Say } from "@/lib/assistant/conversation";
import { loadUnderstand } from "@/lib/assistant/understand";
import { takeOver } from "@/lib/assistant/handoff";
import "./assistant.css";

type Line = { from: "me"; text: string } | ({ from: "bot" } & Bot);

/** The AI assistant (beta), for Staff. It runs in this browser: messages are kept in
 *  this component's memory only. Never send, store or log them (tested in
 *  scripts/test-assistant-privacy.cjs). */
export default function Assistant({ sets, form, onFill, closed }: {
  sets: { id: string; name: string }[]; form: Draft; onFill: (part: Partial<Draft>) => void; closed: boolean;
}) {
  const [lines, setLines] = useState<Line[]>([{ from: "bot", ...HELLO }]);
  const [chat, setChat] = useState<Chat>(NEW_CHAT);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (lines.length > 1) log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [lines, busy]);

  // What was typed in the bar on Home, handed over in memory (taken once).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = takeOver(); if (t) send({ kind: "text", text: t }, t); }, []);

  const send = async (say: Say, shown: string) => {
    if (busy || closed) return;
    setBusy(true);
    setText("");
    setLines((l) => [...l, { from: "me", text: hidePersonalData(shown).text }]);
    try {
      const understand = await loadUnderstand();
      const turn = reply({ ...chat, draft: form }, say, { now: Date.now(), sets, understand });
      setChat(turn.chat);
      if (Object.keys(turn.fill).length) onFill(turn.fill);
      setLines((l) => [...l, ...turn.bot.map((b): Line => ({ from: "bot", ...b }))]);
    } catch {
      setLines((l) => [...l, { from: "bot", text: chat.lang === "ms" ? "Maaf, saya tidak dapat jawab sekarang. Sila isi borang sendiri. Ia berfungsi tanpa saya." : "Sorry, I can't answer right now. Please fill in the form yourself. It works without me." }]);
    } finally {
      setBusy(false);
      box.current?.focus({ preventScroll: true });
    }
  };

  const last = lines.at(-1);
  const choices = !busy && !closed && last?.from === "bot" ? last.choices ?? [] : [];
  return (
    <section className="dash-panel pg-5 ast" aria-labelledby="ast-h">
      <div className="dash-ph ast-head">
        <span className="ast-orb"><Icon name="sparkle" /></span>
        <div><h2 id="ast-h">AI assistant <span className="ast-beta">Beta</span></h2><p>Fills in the form with you</p></div>
        <a href="#rep-title" className="ast-form">Fill in the form myself</a>
      </div>
      <div className="ast-log" ref={log} role="log" aria-live="polite" aria-label="Chat with the assistant" tabIndex={0}>
        {lines.map((l, i) => l.from === "me" ? <p key={i} className="ast-me">{l.text}</p> : (
          <div key={i} className="ast-bot">
            <p>{l.text}</p>
            {l.source && <small>From: {l.source}</small>}
            {l.link && (l.link.href.startsWith("#") ? <a href={l.link.href}>{l.link.label}</a> : <Link href={l.link.href}>{l.link.label}</Link>)}
          </div>
        ))}
        {busy && <p className="ast-bot ast-wait" aria-label="The assistant is reading your message"><i /><i /><i /></p>}
        {choices.length > 0 && (
          <div className="ast-choices">
            {choices.map((c) => <button key={c.label} type="button" onClick={() => send(c.say, c.label)}>{c.label}</button>)}
          </div>
        )}
      </div>
      {/* The box has no name, so even without JavaScript its text cannot be submitted. */}
      <form className="ast-send" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ kind: "text", text }, text.trim()); }}>
        <input ref={box} aria-label="Message to the assistant" placeholder={closed ? "Report sent" : "Type here, in English or Malay"} maxLength={1000}
          autoComplete="off" spellCheck={false} disabled={closed} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" aria-label="Send message" disabled={!text.trim() || busy || closed}><Icon name="arrow" /></button>
      </form>
      <p className="ast-note"><Icon name="lock" /><span>What you type in this chat is not sent or stored by the system. Only the report you send is saved. Please don&apos;t type real personal data. This is a trial version: it can be wrong, and it isn&apos;t legal advice.</span></p>
    </section>
  );
}
