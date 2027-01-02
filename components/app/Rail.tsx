"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { PAGE_ICON } from "./hub/icons";
import Pending from "./hub/Pending";

const isAt = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

// What the number beside a page means, for screen readers.
const COUNT_WORD: Record<string, string> = { "/incidents": "open", "/tasks": "open", "/approvals": "waiting" };

// The side menu: every page by name, the current one as a raised glass pill,
// and how many things are open. On a narrower screen only the icons stay, and
// each shows its name on hover or keyboard focus (shell.css).
export default function Rail({ items, counts = {} }: { items: { href: string; label: string }[]; counts?: Record<string, number> }) {
  const pathname = usePathname();
  return (
    <nav className="rail-nav" aria-label="App" data-tour="nav">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={it.href === "/settings" ? "rail-i rail-foot" : "rail-i"} aria-current={isAt(pathname, it.href) ? "page" : undefined} data-tip={it.label} data-tour={it.href === "/report" ? "report" : undefined}>
          <Icon name={PAGE_ICON[it.href] ?? "home"} />
          <span className="rail-l">{it.label}</span>
          {counts[it.href] ? <b>{counts[it.href]}<span className="sr-only"> {COUNT_WORD[it.href]}</span></b> : null}
          <Pending />
        </Link>
      ))}
    </nav>
  );
}
