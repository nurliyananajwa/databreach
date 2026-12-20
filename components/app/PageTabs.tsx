"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { IconName } from "@/components/app/hub/icons";
import Pending from "@/components/app/hub/Pending";

// The views inside a page, as a light underline switch at the top of the
// sheet (the same look as Home's Overview / Activity log). The top menu says WHERE you are going;
// these tabs show what is INSIDE the page you are on (Inventory: All,
// Sensitive, No owner, Archived). A page with nothing to split shows no tabs.
export type Tab = { href: string; icon: IconName; title: string; sub: string; current?: boolean; metric?: [string, string]; warn?: boolean };

export function TabStrip({ tabs, label = "Views of this page" }: { tabs: Tab[]; label?: string }) {
  const nav = useRef<HTMLElement>(null);
  const active = tabs.find((t) => t.current);
  const current = active?.href;
  useEffect(() => {
    const strip = nav.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !active) return;
    const a = active.getBoundingClientRect();
    const n = strip.getBoundingClientRect();
    if (a.left < n.left || a.right > n.right) strip.scrollLeft += a.left - n.left - 8;
  }, [current]);
  return (
    <nav ref={nav} className="hub-tabs" aria-label={label}>
      {tabs.map((t) => (
        <Link key={t.title + t.href} href={t.href} scroll={false} className={`hub-tab${t.warn ? " warn" : ""}`} aria-current={t.current ? "page" : undefined}>
          <b>{t.title}</b>
          {t.metric && t.metric[1] !== "0" && <span className="n" aria-label={`${t.metric[1]} ${t.metric[0]}`}>{t.metric[1]}</span>}
          <Pending />
        </Link>
      ))}
      {/* The current view's one-line summary ("6 active", "Nothing waiting"). */}
      {active?.sub && <p className={`hub-tabs-note${active.warn ? " warn" : ""}`}>{active.sub}</p>}
    </nav>
  );
}
