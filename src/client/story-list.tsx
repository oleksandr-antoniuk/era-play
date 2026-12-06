"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import type { SummaryDto } from "@/server/sessions/rules";
import { listStories } from "./api";
import { SECONDARY_BUTTON } from "./failure-notice";

type ListState =
  | { kind: "loading" }
  | { kind: "failed"; message: string }
  | { kind: "ready"; stories: SummaryDto[] };

const STATUS_WORDS: Record<SummaryDto["status"], string> = {
  choosing: "choosing a turning point",
  active: "in progress",
  finished: "finished",
};

export function StoryList() {
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Runs on mount, on retry and when Activity shows the page again.
  useEffect(() => {
    let current = true;
    void listStories().then((result) => {
      if (!current) return;
      setState(
        result.ok
          ? { kind: "ready", stories: result.data }
          : { kind: "failed", message: result.failure.message },
      );
    });
    return () => {
      current = false;
    };
  }, [attempt]);

  // A failure message is not shown again when the page returns.
  useLayoutEffect(() => {
    return () => setState((previous) => (previous.kind === "failed" ? { kind: "loading" } : previous));
  }, []);

  if (state.kind === "loading") {
    return (
      <p role="status" className="text-base text-zinc-600 dark:text-zinc-400">
        Loading your stories…
      </p>
    );
  }
  if (state.kind === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 text-base text-red-700 dark:text-red-400">
        <p className="break-words">{state.message}</p>
        <button
          type="button"
          className={SECONDARY_BUTTON}
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (state.stories.length === 0) return null;

  return (
    <section aria-labelledby="your-stories" className="flex flex-col gap-3">
      <h2 id="your-stories" className="text-xl font-semibold">
        Your stories
      </h2>
      <ul className="flex flex-col gap-2">
        {state.stories.map((story) => (
          <li key={story.id}>
            <Link
              href={`/s/${encodeURIComponent(story.id)}`}
              className="block rounded-md border border-zinc-300 p-3 text-base dark:border-zinc-700"
            >
              <span className="block font-medium break-words">{story.leader.name}</span>
              <span className="block break-words text-zinc-600 dark:text-zinc-400">
                {story.turningPoint
                  ? `${story.turningPoint.title} (${story.turningPoint.year})`
                  : "turning point not chosen yet"}
              </span>
              <span className="block text-zinc-600 dark:text-zinc-400">{STATUS_WORDS[story.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
