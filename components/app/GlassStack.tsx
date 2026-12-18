import Link from "next/link";

export type StackItem = { href: string; label: string; text: string };

// Keep all actionable alerts visible. A rotating stack hid important work,
// especially for a DPO with several concurrent response obligations.
export default function GlassStack({ items }: { items: StackItem[] }) {
  if (!items.length) return null;
  return (
    <aside className="hub-stack" aria-label="Needs your attention">
      {items.map((it) => (
        <Link key={it.href + it.text} href={it.href} className="hub-glass card">
          <small>{it.label}</small>
          <span>{it.text}</span>
        </Link>
      ))}
    </aside>
  );
}
