"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/app/hub/icons";
import { alertHref } from "@/lib/incidents";
import type { PreviewAlert } from "@/lib/unread";
import { alertTone, alertTitle, alertDetail, ALERT_ICON } from "@/components/app/alert-look";
import { bellPreview } from "@/components/app/bell-actions";

// "2 min ago", "3 h ago" (same day), "Yesterday", then the date: days are
// Malaysian calendar days, not 24-hour spans.
const day = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const klDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }); // YYYY-MM-DD
function ago(iso: string, now: number) {
  const t = new Date(iso).getTime();
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const that = klDate.format(t);
  if (that === klDate.format(now)) return `${Math.round(m / 60)} h ago`;
  if (that === klDate.format(now - 864e5)) return "Yesterday";
  return day.format(t);
}

// The bell opens a small preview of the newest unread notifications, each
// leading to what it is about, with a way to the full Notifications page.
// A disclosure (button + panel), like the account menu: plain Tab order.
// Opening it reads the list and marks nothing as read. The panel is drawn in
// <body>, placed under the bell: inside the blurred top bar the page would
// show through it.
export function BellLink({ unread }: { unread: number }) {
  const here = usePathname() === "/notifications";
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PreviewAlert[] | null | undefined>(undefined);
  const [loading, start] = useTransition();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; right: number; left?: number } | null>(null);
  const close = (focusBell = false) => { setOpen(false); if (focusBell) btn.current?.focus(); };

  // fresh list every time it opens (the count may have changed since)
  useEffect(() => {
    if (!open) return;
    start(async () => { setItems(await bellPreview().catch(() => null)); });
    const place = () => { const r = btn.current?.getBoundingClientRect(); if (!r) return; const phone = window.innerWidth <= 860; setAt(phone ? { top: r.bottom + 12, left: 10, right: 10 } : { top: r.bottom + 12, right: Math.max(10, window.innerWidth - r.right - 6) }); };
    place();
    window.addEventListener("resize", place);
    const onDown = (e: PointerEvent) => { const t = e.target as Node; if (!box.current?.contains(t) && !panel.current?.contains(t)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(true); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("resize", place); document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // keyboard: move into the panel when it opens (Escape brings you back)
  useEffect(() => { if (open && at) panel.current?.querySelector<HTMLElement>(".bell-x")?.focus(); }, [open, at]);

  const now = Date.now();
  const list = items ?? [];
  return (
    <div className="hub-bellbox" ref={box}>
      <button
        ref={btn}
        type="button"
        className="hub-bell"
        data-tour="bell"
        aria-current={here ? "page" : undefined}
        aria-expanded={open}
        aria-controls={id}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" className="size-5" />
        {!!unread && <span className="hub-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && at && createPortal(
      <div ref={panel} id={id} className="bell-panel" role="region" aria-label="Latest notifications" style={at}>
        <div className="bell-head">
          <b>Notifications</b>
          {unread > 0 && <small>{unread} unread</small>}
          <button type="button" className="bell-x" aria-label="Close" onClick={() => close(true)}><Icon name="x" /></button>
        </div>
        {items === undefined || (loading && !items) ? (
          <p className="bell-note" aria-live="polite">Loading…</p>
        ) : items === null ? (
          <p className="bell-note" aria-live="polite">Couldn&apos;t load your notifications. Open the full list instead.</p>
        ) : list.length === 0 ? (
          <div className="bell-empty"><span aria-hidden="true"><Icon name="check" /></span><b>You&apos;re all caught up</b><small>Nothing unread. Reminders before each deadline will show here.</small></div>
        ) : (
          <ul className="bell-list">
            {list.map((a) => {
              const href = alertHref(a) ?? "/notifications";
              return (
                <li key={a.id}>
                  <Link href={href} className={`bell-row ${alertTone(a)}`} onClick={() => close()}>
                    <span className="bell-ic" aria-hidden="true"><Icon name={ALERT_ICON[a.kind] ?? "bell"} /></span>
                    <span className="bell-txt"><b>{alertTitle(a)}</b><span>{alertDetail(a)}</span></span>
                    <time dateTime={a.created_at}>{ago(a.created_at, now)}</time>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {list.length > 0 && unread > list.length && <p className="bell-more">Showing the newest {list.length} of {unread} unread</p>}
        <Link href="/notifications" className="bell-all" onClick={() => close()}>View all notifications<Icon name="arrow" /></Link>
      </div>, document.body)}
    </div>
  );
}
