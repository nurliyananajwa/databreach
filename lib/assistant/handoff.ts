// Carries what someone typed in the "Tell me what happened" bar on Home to the
// AI assistant on Report a breach. It is a variable in this browser tab's
// memory only: never put in the web address, storage, a cookie or a request,
// so the assistant's promise (chat text is not sent or stored) stays true.
// It survives the in-app move from Home to the report page and is gone on a
// reload. The assistant takes it once.
let pending: string | null = null;

export function handOver(text: string) { pending = text.slice(0, 1000); }
export function takeOver(): string | null { const t = pending; pending = null; return t; }
