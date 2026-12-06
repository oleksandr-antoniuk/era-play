import { NewStoryForm } from "@/client/new-story-form";
import { StoryList } from "@/client/story-list";
import { LEADER_NAME_MAX, TYPED_NAME_MIN } from "@/server/story/rules";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-12 sm:py-24">
      <header className="flex flex-col gap-4">
        <h1 className="text-4xl font-semibold tracking-tight">Era Play</h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          Step into the shoes of a famous business leader and replay the
          decisions that shaped their career.
        </p>
      </header>
      <NewStoryForm nameMin={TYPED_NAME_MIN} nameMax={LEADER_NAME_MAX} />
      <StoryList />
    </main>
  );
}
