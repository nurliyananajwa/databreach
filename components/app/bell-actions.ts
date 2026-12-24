"use server";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { latestUnread, type PreviewAlert } from "@/lib/unread";

// The bell's preview: this person's newest unread alerts (RLS keeps it to
// their own). Loaded only when the preview opens, so pages stay fast. Reading
// the preview marks nothing as read.
export async function bellPreview(): Promise<PreviewAlert[] | null> {
  const me = await getCurrentUser(); // signed-in, active people only (redirects otherwise)
  return latestUnread(await createClient(), me.role === "staff");
}
