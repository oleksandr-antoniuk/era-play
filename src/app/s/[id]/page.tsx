import { Suspense } from "react";
import { StoryScreen } from "@/client/story-screen";
import { DECISION_MAX } from "@/server/story/rules";

// Explicit params type: generated route types do not exist when `tsc` runs before `next build`.
export default function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:py-16">
          <p role="status" className="text-base text-zinc-600 dark:text-zinc-400">
            Loading the story…
          </p>
        </main>
      }
    >
      <StoryScreen params={params} decisionMax={DECISION_MAX} />
    </Suspense>
  );
}
