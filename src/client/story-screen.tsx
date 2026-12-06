"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { StoryDto } from "@/server/sessions/rules";
import { chooseTurningPoint, getStory, submitDecision } from "./api";
import { FailureNotice, SECONDARY_BUTTON } from "./failure-notice";
import { reactionTo, type Failure } from "./failure";
import {
  ChosenPoint,
  DecisionForm,
  StoryHeader,
  TurnList,
  TurningPointCards,
} from "./story-view";
import { useRequest } from "./use-request";

type Load =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "failed"; message: string }
  | { kind: "ready"; story: StoryDto; movedOn: boolean };

const loading = (
  <p role="status" className="text-base text-zinc-600 dark:text-zinc-400">
    Loading the story…
  </p>
);

export function StoryScreen({
  params,
  decisionMax,
}: {
  params: Promise<{ id: string }>;
  decisionMax: number;
}) {
  const { id } = use(params);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reloads, setReloads] = useState(0);
  const [draft, setDraft] = useState("");
  const actionCount = useRef(0);
  const drawMovedOn = useRef(false);

  const onSuccess = useCallback((story: StoryDto) => {
    drawMovedOn.current = false;
    setLoad({ kind: "ready", story, movedOn: false });
    setDraft("");
  }, []);

  const onFailure = useCallback((failure: Failure) => {
    const reaction = reactionTo(failure);
    if (reaction === "missing") setLoad({ kind: "missing" });
    if (reaction === "reload") {
      drawMovedOn.current = true;
      setLoad({ kind: "loading" });
      setReloads((count) => count + 1);
    }
  }, []);

  const { pending, failure, run, retry, reset } = useRequest(onSuccess, onFailure);

  // Runs on mount, on a reload and when Activity shows the page again.
  useEffect(() => {
    let current = true;
    const startedAfter = actionCount.current;
    void getStory(id).then((result) => {
      if (!current || startedAfter !== actionCount.current) return;
      if (result.ok) {
        const movedOn = drawMovedOn.current;
        drawMovedOn.current = false;
        setLoad({ kind: "ready", story: result.data, movedOn });
      } else if (reactionTo(result.failure) === "missing") {
        setLoad({ kind: "missing" });
      } else {
        setLoad({ kind: "failed", message: result.failure.message });
      }
    });
    return () => {
      current = false;
    };
  }, [id, reloads]);

  // Runs when the page is hidden: no message or notice is shown on return.
  useLayoutEffect(() => {
    return () => {
      reset();
      drawMovedOn.current = false;
      setLoad((previous) => {
        if (previous.kind === "failed") return { kind: "loading" };
        if (previous.kind === "ready" && previous.movedOn) return { ...previous, movedOn: false };
        return previous;
      });
    };
  }, [reset]);

  function choose(pointIndex: number) {
    actionCount.current += 1;
    void run(() => chooseTurningPoint(id, pointIndex));
  }

  function decide(story: StoryDto) {
    const turnIndex = story.turns[story.turns.length - 1].index;
    const decision = draft.trim();
    actionCount.current += 1;
    void run(() => submitDecision(id, turnIndex, decision));
  }

  const shown = failure && reactionTo(failure) !== "reload" && reactionTo(failure) !== "missing" ? failure : null;
  const notice = shown && <FailureNotice failure={shown} onRetry={retry} />;
  const writing = pending && (
    <p role="status" className="text-base text-zinc-600 dark:text-zinc-400">
      The narrator is writing…
    </p>
  );

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 sm:py-16">
      {renderLoad()}
    </main>
  );

  function renderLoad() {
    switch (load.kind) {
      case "loading":
        return loading;
      case "missing":
        return (
          <div className="flex flex-col items-start gap-3">
            <h1 className="text-2xl font-semibold">Story not found</h1>
            <p className="text-base">This story does not exist or belongs to another browser.</p>
            <Link href="/" className="text-base underline">
              Back to the home page
            </Link>
          </div>
        );
      case "failed":
        return (
          <div role="alert" className="flex flex-col items-start gap-2 text-base text-red-700 dark:text-red-400">
            <p className="break-words">{load.message}</p>
            <button
              type="button"
              className={SECONDARY_BUTTON}
              onClick={() => {
                setLoad({ kind: "loading" });
                setReloads((count) => count + 1);
              }}
            >
              Try again
            </button>
          </div>
        );
      case "ready":
        return renderStory(load.story, load.movedOn);
    }
  }

  function renderStory(story: StoryDto, movedOn: boolean) {
    const chosen = story.chosenPointIndex === null ? undefined : story.turningPoints[story.chosenPointIndex];
    return (
      <>
        <StoryHeader leader={story.leader} />
        {movedOn && (
          <p role="status" className="rounded-md border border-zinc-400 p-3 text-base dark:border-zinc-600">
            This story has moved on since you last saw it. Here is where it stands now.
          </p>
        )}
        {renderBody(story, chosen)}
      </>
    );
  }

  function renderBody(story: StoryDto, chosen: StoryDto["turningPoints"][number] | undefined) {
    switch (story.status) {
      case "choosing":
        return (
          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Pick a turning point</h2>
            <TurningPointCards points={story.turningPoints} disabled={pending} onChoose={choose} />
            {writing}
            {notice}
          </section>
        );
      case "active":
        return (
          <>
            {chosen && <ChosenPoint point={chosen} />}
            <TurnList turns={story.turns} finished={false} />
            <DecisionForm
              value={draft}
              max={decisionMax}
              disabled={pending}
              onChange={setDraft}
              onSubmit={() => decide(story)}
            />
            {writing}
            {notice}
          </>
        );
      case "finished":
        return (
          <>
            {chosen && <ChosenPoint point={chosen} />}
            <TurnList turns={story.turns} finished />
            <Link href="/" className="text-base underline">
              Start a new story
            </Link>
          </>
        );
    }
  }
}
