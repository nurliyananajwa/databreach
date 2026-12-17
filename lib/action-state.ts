// What a form's server action returns, shared by every action file.
export type ActionState = { error?: string; ok?: string; draftRevision?: number };

/** Revisions are UI-only: a failed draft save never invalidates a record error. */
export function afterDraftSave(previous: ActionState, result: ActionState): ActionState {
  return { ...result, draftRevision: (previous.draftRevision ?? 0) + (result.ok ? 1 : 0) };
}

/** A record attempt belongs to the saved draft revision it was made against. */
export function recordMessageForDraft(state: ActionState, currentRevision: number): ActionState {
  return (state.draftRevision ?? 0) === currentRevision ? state : {};
}

/** Show the database's own message when it was written for people (it matches
 *  `plain`); otherwise show the fallback, never a raw database error. */
export const failWith = (plain: RegExp) => (message: string | undefined, fallback: string): ActionState =>
  ({ error: message && plain.test(message) ? message : fallback });

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
