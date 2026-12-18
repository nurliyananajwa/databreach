import Link from "next/link";

export type StackItem = { href: string; label: string; text: string };

// All attention items stay visible and individually actionable. The compact
// glass cards sit below the radar rather than obscuring the scan surface.
export default function GlassStack({ items }: { items: StackItem[] }) {
  if (!items.length) return null;
  return (
    <aside className="hub-stack" aria-label="Needs your attention">
      {items.map((it) => (
        <Link key={it.href + it.text} href={it.href} className="hub-glass card">
          <small>Needs your attention · {it.label}</small><span>{it.text}</span>
        </Link>
      ))}
    </aside>
  );
}
