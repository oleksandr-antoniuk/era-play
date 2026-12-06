"use client";

import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useState, type FormEvent } from "react";
import { createStory } from "./api";
import { FailureNotice, PRIMARY_BUTTON } from "./failure-notice";
import { lengthState } from "./text";
import { useRequest } from "./use-request";

export function NewStoryForm({ nameMin, nameMax }: { nameMin: number; nameMax: number }) {
  const router = useRouter();
  const inputId = useId();
  const messageId = useId();
  const [name, setName] = useState("");
  const [lengthMessage, setLengthMessage] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { pending, failure, run, retry, reset } = useRequest((story: { id: string }) => {
    setLeaving(true);
    router.push(`/s/${encodeURIComponent(story.id)}`);
  });

  // Runs when the page is hidden: Back or a link then shows an empty, usable form.
  useLayoutEffect(() => {
    return () => {
      setLeaving(false);
      setName("");
      setLengthMessage(false);
      reset();
    };
  }, [reset]);

  const busy = pending || leaving;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (lengthState(name, { min: nameMin, max: nameMax }).state !== "ok") {
      reset();
      setLengthMessage(true);
      return;
    }
    void run(() => createStory(name.trim()));
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor={inputId} className="text-base font-medium">
        Business leader
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          type="text"
          value={name}
          disabled={busy}
          autoComplete="off"
          placeholder="e.g. Tim Cook"
          aria-describedby={messageId}
          onChange={(event) => {
            setName(event.target.value);
            setLengthMessage(false);
          }}
          className="min-h-11 flex-1 rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base disabled:opacity-50 dark:border-zinc-600"
        />
        <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
          Start
        </button>
      </div>
      <div id={messageId} className="flex flex-col gap-2">
        {busy && (
          <p role="status" className="text-base text-zinc-600 dark:text-zinc-400">
            Finding turning points…
          </p>
        )}
        {lengthMessage && (
          <p role="alert" className="text-base text-red-700 dark:text-red-400">
            The name must be {nameMin}-{nameMax} characters.
          </p>
        )}
        {failure && !lengthMessage && <FailureNotice failure={failure} onRetry={retry} />}
      </div>
    </form>
  );
}
