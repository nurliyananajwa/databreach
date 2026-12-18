"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export type StackItem = { href: string; label: string; text: string };

// A small stack of glass cards in Home's header. Every few seconds the front
// card moves to the back. It pauses while the pointer or keyboard is on it,
// and stays still for people who ask for reduced motion. Only the front card
// can be clicked or reached with the keyboard.
export default function GlassStack({ items }: { items: StackItem[] }) {
  const [front, setFront] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (items.length < 2 || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setFront((f) => (f + 1) % items.length), 4500);
    return () => clearInterval(t);
  }, [items.length, paused]);

  if (!items.length) return null;
  return (
    <div className="hub-stack" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {items.map((it, n) => {
        const place = (n - front + items.length) % items.length; // 0 = front
        return (
          <Link key={it.href + it.text} href={it.href} className="hub-glass card" data-place={Math.min(place, 2)}
            tabIndex={place === 0 ? 0 : -1} aria-hidden={place !== 0}>
            <small>Needs your attention · {it.label}</small>
            <span>{it.text}</span>
          </Link>
        );
      })}
      {items.length > 1 && (
        <div className="dots" aria-hidden="true">{items.map((it, n) => <i key={it.text} className={n === front ? "on" : undefined} />)}</div>
      )}
    </div>
  );
}
