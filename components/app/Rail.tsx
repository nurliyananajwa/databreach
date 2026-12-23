"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { PAGE_ICON } from "./hub/icons";
import Pending from "./hub/Pending";

const isAt = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

// The menu as a slim rail of icons on the left. The current page is the raised
// one; every icon shows its name on hover or keyboard focus, and the top bar
// shows the current page's name (PageName).
export default function Rail({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="rail-nav" aria-label="App" data-tour="nav">
      {items.map((it) => (
        <Link key={it.href} href={it.href} aria-current={isAt(pathname, it.href) ? "page" : undefined} aria-label={it.label} data-tip={it.label}>
          <Icon name={PAGE_ICON[it.href] ?? "home"} />
          <Pending />
        </Link>
      ))}
    </nav>
  );
}

// The current page's icon and name, at the start of the top bar.
export function PageName({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const at = items.filter((it) => isAt(pathname, it.href)).sort((a, b) => b.href.length - a.href.length)[0];
  if (!at) return null;
  return <span className="dash-page"><Icon name={PAGE_ICON[at.href] ?? "home"} />{at.label}</span>;
}
