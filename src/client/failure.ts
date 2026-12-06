import type { ErrorCode } from "@/server/http/errors";

export type Failure = { code: ErrorCode | "unreachable"; message: string };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; failure: Failure };
export type Reaction = "retry" | "fix_input" | "reload" | "missing";

const UNREACHABLE_MESSAGE = "Could not reach the server. Please try again.";

const REACTIONS: Record<Failure["code"], Reaction> = {
  llm_unavailable: "retry",
  internal: "retry",
  unreachable: "retry",
  unknown_leader: "fix_input",
  invalid_input: "fix_input",
  rate_limited: "fix_input",
  conflict: "reload",
  not_found: "missing",
};

export function reactionTo(failure: Pick<Failure, "code">): Reaction {
  return REACTIONS[failure.code];
}

export const unreachable: Failure = { code: "unreachable", message: UNREACHABLE_MESSAGE };

function isKnownCode(code: unknown): code is Failure["code"] {
  return typeof code === "string" && Object.hasOwn(REACTIONS, code);
}

/** Anything that is not the API's `{ error: { code, message } }` shape is `unreachable`. */
export function parseFailure(body: unknown): Failure {
  if (typeof body === "object" && body !== null && "error" in body) {
    const error = body.error;
    if (typeof error === "object" && error !== null && "code" in error && "message" in error) {
      const { code, message } = error;
      if (isKnownCode(code) && typeof message === "string" && message !== "") {
        return { code, message };
      }
    }
  }
  return unreachable;
}
