import Link from "next/link";
import { useId, type FormEvent } from "react";
import type { StoryDto } from "@/server/sessions/rules";
import { PRIMARY_BUTTON } from "./failure-notice";
import { lengthState } from "./text";

const TEXT = "whitespace-pre-wrap break-words";

export function StoryHeader({ leader }: { leader: StoryDto["leader"] }) {
  return (
    <header className="flex flex-col gap-1">
      <Link href="/" className="text-base underline">
        Era Play
      </Link>
      <h1 className={`text-3xl font-semibold tracking-tight ${TEXT}`}>{leader.name}</h1>
      <p className={`text-base text-zinc-600 dark:text-zinc-400 ${TEXT}`}>{leader.role}</p>
    </header>
  );
}

export function TurningPointCards({
  points,
  disabled,
  onChoose,
}: {
  points: StoryDto["turningPoints"];
  disabled: boolean;
  onChoose: (index: number) => void;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {points.map((point, index) => (
        <li key={index}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChoose(index)}
            className="flex w-full flex-col gap-1 rounded-md border border-zinc-400 p-4 text-left text-base disabled:opacity-50 dark:border-zinc-600"
          >
            <span className={`font-semibold ${TEXT}`}>
              {point.title} ({point.year})
            </span>
            <span className={TEXT}>{point.summary}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ChosenPoint({ point }: { point: StoryDto["turningPoints"][number] }) {
  return (
    <h2 className={`text-xl font-semibold ${TEXT}`}>
      {point.title} ({point.year})
    </h2>
  );
}

export function TurnList({
  turns,
  finished,
}: {
  turns: StoryDto["turns"];
  finished: boolean;
}) {
  return (
    <ol className="flex flex-col gap-6">
      {turns.map((turn, position) => (
        <li key={turn.index} className="flex flex-col gap-3">
          {finished && position === turns.length - 1 && (
            <p className="text-base font-semibold uppercase tracking-wide">Epilogue</p>
          )}
          <p className={`text-base leading-relaxed ${TEXT}`}>{turn.narrative}</p>
          {turn.decision !== null && (
            <blockquote className="border-l-4 border-zinc-400 pl-3 dark:border-zinc-600">
              <p className="text-base font-medium">Your decision</p>
              <p className={`text-base ${TEXT}`}>{turn.decision}</p>
            </blockquote>
          )}
        </li>
      ))}
    </ol>
  );
}

export function DecisionForm({
  value,
  max,
  disabled,
  onChange,
  onSubmit,
}: {
  value: string;
  max: number;
  disabled: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const boxId = useId();
  const counterId = useId();
  const { state, length } = lengthState(value, { min: 1, max });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (state === "ok" && !disabled) onSubmit();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={boxId} className="text-base font-medium">
        What do you decide?
      </label>
      <textarea
        id={boxId}
        value={value}
        rows={5}
        disabled={disabled}
        aria-describedby={counterId}
        aria-invalid={state === "too_long"}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full rounded-md border bg-transparent p-3 text-base disabled:opacity-50 ${
          state === "too_long" ? "border-red-600" : "border-zinc-400 dark:border-zinc-600"
        }`}
      />
      <p
        id={counterId}
        className={`text-sm ${state === "too_long" ? "font-medium text-red-700 dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}`}
      >
        {length} of {max}
        {state === "too_long" && " — too long"}
      </p>
      <div>
        <button type="submit" disabled={disabled || state !== "ok"} className={PRIMARY_BUTTON}>
          Decide
        </button>
      </div>
    </form>
  );
}
