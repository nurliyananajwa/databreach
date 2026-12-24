// One rule for "unread" everywhere (the bell, Home): an alert stops counting
// once nothing can be done about it, because its incident is closed or its
// deadline is no longer open. It still shows on the Notifications page.
export type UnreadRow = { incidents: { status: string } | null; deadlines: { status: string } | null };
export const stillActionable = (a: UnreadRow) => a.incidents?.status !== "closed" && (!a.deadlines || a.deadlines.status === "open");
/** Select this, with read_at null, and count with countUnread. */
export const UNREAD_SELECT = "id, incidents(status), deadlines(status)";
export const UNREAD_LIMIT = 200;
export const countUnread = (rows: UnreadRow[] | null | undefined) => (rows ?? []).filter(stillActionable).length;
