import { LlmUnavailableError } from "@/server/llm/fallback";

const ERRORS = {
  invalid_input: { status: 400, message: "The request is invalid." },
  not_found: { status: 404, message: "Story not found." },
  conflict: { status: 409, message: "That action does not fit the current state of the story." },
  unknown_leader: { status: 422, message: "That name is not a business leader we recognize." },
  rate_limited: { status: 429, message: "Too many stories created today. Please try again later." },
  llm_unavailable: {
    status: 503,
    message: "The narrator is unavailable right now. Please try again.",
  },
  internal: { status: 500, message: "Something went wrong. Please try again." },
} as const;

export type ErrorCode = keyof typeof ERRORS;

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string = ERRORS[code].message,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function errorResponse(code: ErrorCode, message: string): Response {
  return Response.json({ error: { code, message } }, { status: ERRORS[code].status });
}

/** Names and driver codes along the cause chain only: Drizzle's message and `params` hold the owner id. */
function describeError(error: unknown): string {
  const parts: string[] = [];
  for (let e = error; e instanceof Error && parts.length < 5; e = e.cause) {
    const code = (e as { code?: unknown }).code;
    parts.push(typeof code === "string" ? `${e.name}(${code})` : e.name);
  }
  return parts.join(" <- ") || typeof error;
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) return errorResponse(error.code, error.message);
  if (error instanceof LlmUnavailableError) {
    return errorResponse("llm_unavailable", ERRORS.llm_unavailable.message);
  }
  console.error("unexpected error", describeError(error));
  return errorResponse("internal", ERRORS.internal.message);
}

/**
 * `undefined` when the body is not JSON, so the body schema rejects it. Requiring an
 * `application/json` Content-Type keeps cross-site form posts out: browsers must preflight it.
 */
export async function readJson(request: Request): Promise<unknown> {
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") return undefined;
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
