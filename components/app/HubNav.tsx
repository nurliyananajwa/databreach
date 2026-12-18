"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import Icon, { PAGE_ICON } from "./hub/icons";
import Pending from "./hub/Pending";

// Label every destination, and scroll the active item into the visible strip
// without moving the page itself. Menu permissions remain server-defined.
export default function HubNav({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = nav.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !active) return;
    const a = active.getBoundingClientRect();
    const n = strip.getBoundingClientRect();
    if (a.left < n.left || a.right > n.right) strip.scrollLeft += a.left - n.left - 8;
  }, [pathname]);
  return (
    <nav ref={nav} className="hub-nav" aria-label="App" data-tour="nav">
      {items.map((it) => {
        const active = pathname === it.href || pathname.startsWith(it.href + "/");
        return (
          <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined} aria-label={it.label}>
            <Icon name={PAGE_ICON[it.href] ?? "home"} />
            <span>{it.label}</span>
            <Pending />
          </Link>
        );
      })}
    </nav>
  );
}
