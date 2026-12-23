/** Initials in a soft colour picked from the name, for a real person only. */
export default function Avatar({ name }: { name?: string | null }) {
  if (!name) return <i className="dash-av none" aria-hidden="true" />;
  const parts = name.trim().split(/\s+/);
  const ini = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
  return <span className={`dash-av h${hue}`} title={name} aria-hidden="true">{ini}</span>;
}

