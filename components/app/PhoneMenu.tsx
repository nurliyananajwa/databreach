"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import Icon, { PAGE_ICON } from "./hub/icons";

const isAt = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

// On a phone the rail is hidden and this button opens every page by name.
// A disclosure (button + list of links), closed by Escape, a tap outside or
// choosing a page.
export default function PhoneMenu({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="pm" ref={box}>
      <button type="button" className="pm-btn" aria-expanded={open} aria-controls={id} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? "x" : "list"} />
      </button>
      <nav id={id} className="pm-panel" aria-label="App" hidden={!open}>
        {[...items, { href: "/settings", label: "Settings" }].map((it) => (
          <Link key={it.href} href={it.href} aria-current={isAt(pathname, it.href) ? "page" : undefined} onClick={() => setOpen(false)}>
            <Icon name={PAGE_ICON[it.href] ?? "home"} />{it.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
