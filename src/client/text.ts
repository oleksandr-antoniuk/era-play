export type LengthState = { state: "ok" | "too_short" | "too_long"; length: number };

/** Counts UTF-16 code units after trimming, the measure the server's text schema uses. */
export function lengthState(value: string, limits: { min: number; max: number }): LengthState {
  const length = value.trim().length;
  if (length < limits.min) return { state: "too_short", length };
  if (length > limits.max) return { state: "too_long", length };
  return { state: "ok", length };
}
