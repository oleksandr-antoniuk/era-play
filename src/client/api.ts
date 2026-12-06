import type { StoryDto, SummaryDto } from "@/server/sessions/rules";
import { parseFailure, unreachable, type ApiResult } from "./failure";

async function call<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<ApiResult<T>> {
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    payload = await response.json();
  } catch {
    return { ok: false, failure: unreachable };
  }
  if (!response.ok) return { ok: false, failure: parseFailure(payload) };
  return { ok: true, data: payload as T };
}

const storyPath = (id: string) => `/api/sessions/${encodeURIComponent(id)}`;

export const createStory = (leaderName: string) =>
  call<StoryDto>("/api/sessions", "POST", { leaderName });

export async function listStories(): Promise<ApiResult<SummaryDto[]>> {
  const result = await call<{ sessions: SummaryDto[] }>("/api/sessions", "GET");
  return result.ok ? { ok: true, data: result.data.sessions } : result;
}

export const getStory = (id: string) => call<StoryDto>(storyPath(id), "GET");

export const chooseTurningPoint = (id: string, pointIndex: number) =>
  call<StoryDto>(`${storyPath(id)}/choose`, "POST", { pointIndex });

export const submitDecision = (id: string, turnIndex: number, decision: string) =>
  call<StoryDto>(`${storyPath(id)}/decisions`, "POST", { turnIndex, decision });
