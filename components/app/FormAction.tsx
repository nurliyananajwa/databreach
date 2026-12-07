"use client";

import { startTransition, useActionState } from "react";
import Icon from "@/components/app/hub/icons";
import type { ActionState } from "@/lib/action-state";

// Submit without React's automatic form reset, which would wipe what was typed
// when the database refuses a save (bug found 24 Nov).
export function useAction(fn: (prev: ActionState, form: FormData) => Promise<ActionState>) {
  const [state, action, pending] = useActionState<ActionState, FormData>(fn, {});
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    // The button that was pressed says what to do (e.g. save or send for approval).
    const by = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (by?.name) data.set(by.name, by.value);
    startTransition(() => action(data));
  };
  return { state, pending, onSubmit };
}

export function Message({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="hub-msg-err">{state.error}</p>;
  if (state.ok) return <p role="status" className="hub-msg-ok"><Icon name="check" className="size-4" />{state.ok}</p>;
  return null;
}
