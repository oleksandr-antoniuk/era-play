import { reactionTo, type Failure } from "./failure";

/** The failure's message, with a retry control when the reaction is `retry`. */
export function FailureNotice({ failure, onRetry }: { failure: Failure; onRetry: () => void }) {
  const reaction = reactionTo(failure);
  return (
    <div role="alert" className="flex flex-col items-start gap-2 text-base text-red-700 dark:text-red-400">
      <p className="break-words">{failure.message}</p>
      {reaction === "retry" && (
        <button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>
          Try again
        </button>
      )}
    </div>
  );
}

export const PRIMARY_BUTTON =
  "min-h-11 rounded-md bg-foreground px-4 py-2 text-base font-medium text-background disabled:opacity-50";
export const SECONDARY_BUTTON =
  "min-h-11 rounded-md border border-zinc-400 px-4 py-2 text-base font-medium dark:border-zinc-600";
