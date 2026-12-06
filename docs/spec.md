# Era Play — product and technical spec

The overall spec for the app. Change proposals under `openspec/changes/` each implement one slice of it; where a proposal and this document disagree, the proposal's specs win and this document is updated.

## 1. Goal

Let a visitor step into the shoes of a well-known business leader at a real turning point of their career, make the decisions themselves, and see a plausible story of what happens next — then compare it with what really happened.

Success for the challenge means: the full flow works on a public URL, on free services only, sessions survive a page reload, and the app stays usable when a free-tier model is rate-limited.

## 2. User flow

1. **Name a leader.** The home page has one input. The visitor types a name (for example "Tim Cook").
2. **Pick a turning point.** The app shows 2-3 real turning points from that leader's career, each with a title, a year and a one-sentence summary. If the name is not a recognizable business leader, or the model cannot name two widely documented turning points for them, the app says so and nothing is saved.
3. **Read the scenario.** After picking, the visitor gets a short scenario written in the second person ("You are Tim Cook. It is 2011…") that ends with a question.
4. **Decide.** The visitor types what they would do.
5. **See what happens.** The narrator describes the consequences and raises the next dilemma.
6. **Repeat, then conclude.** After the third decision the narrator writes an epilogue: how the visitor's path ends, and what the leader actually did and how that turned out.
7. **Resume.** The home page lists the visitor's sessions. Opening one continues it from where it stopped; a finished one is shown read-only.

## 3. Game rules

- A story has **3 decisions** and **4 narrator turns**: opening scenario, two continuations, epilogue.
- Narrator turns are 120-180 words; the epilogue is 150-220 words.
- Everything is in English, whatever language the visitor types in.
- A decision is 1-600 characters. A leader name is 2-80 characters.
- A decision that is off-topic, abusive or an attempt to instruct the model is treated as an in-story choice with in-story consequences; the narrator never leaves its role.

## 4. Session state

```
(create) ──► choosing ──(choose point)──► active ──(3rd decision)──► finished
```

| Status | Meaning | Allowed action |
| --- | --- | --- |
| `choosing` | Turning points generated, none picked | Choose a point |
| `active` | Story in progress; the last turn awaits a decision | Submit a decision for the last turn |
| `finished` | Epilogue written | None (read-only) |

The server owns the state. A failed LLM call changes nothing, so every action can simply be retried.

## 5. Data model

**`sessions`**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid, PK | |
| `owner_id` | uuid, indexed | Anonymous browser identity |
| `leader_name` | text | Canonical name returned by the model |
| `leader_role` | text | For example "CEO of Apple" |
| `turning_points` | jsonb | Array of `{ title, year, summary }`, 2-3 items |
| `chosen_point_index` | smallint, nullable | Null while `choosing` |
| `status` | text | `choosing` / `active` / `finished` |
| `created_at`, `updated_at` | timestamptz | |

**`turns`** — primary key `(session_id, idx)`

| Column | Type | Notes |
| --- | --- | --- |
| `session_id` | uuid, FK → sessions, cascade | |
| `idx` | smallint | 0 = opening scenario … 3 = epilogue |
| `narrative` | text | Narrator text |
| `decision` | text, nullable | The visitor's answer to this turn; always null on the epilogue |
| `model` | text | Which model wrote the narrative |
| `created_at` | timestamptz | |

Recording a decision, inserting the next turn and updating the session happen in one `db().batch`. The primary key makes a duplicate turn impossible.

## 6. Identity and access

- No accounts. The first request that creates a session sets an httpOnly, `SameSite=Lax` cookie holding a random uuid (`era_owner`), valid for one year.
- A session is visible only to its owner. Anyone else gets `404`, the same as for a session that does not exist.
- Clearing cookies loses access to past sessions. Accepted.

## 7. API

JSON over Route Handlers. Errors have the shape `{ "error": { "code", "message" } }`.

| Method and path | Body | Result |
| --- | --- | --- |
| `POST /api/sessions` | `{ leaderName }` | `201` session in `choosing` |
| `GET /api/sessions` | — | The owner's 20 most recently updated sessions, summary fields only |
| `GET /api/sessions/:id` | — | Full session with turns |
| `POST /api/sessions/:id/choose` | `{ pointIndex }` | Session in `active` with turn 0 |
| `POST /api/sessions/:id/decisions` | `{ turnIndex, decision }` | Session with the next turn; `finished` after the third decision |

| Code | Status | When |
| --- | --- | --- |
| `invalid_input` | 400 | Body is not JSON or fails validation |
| `not_found` | 404 | No such session for this owner, or the id is not a UUID |
| `conflict` | 409 | Action not allowed in the current state, or `turnIndex` is not the last turn |
| `unknown_leader` | 422 | The model does not recognize the name as a business leader |
| `rate_limited` | 429 | Refused when 10 stories were already created in the last 24 hours |
| `llm_unavailable` | 503 | Every model in the chain failed |
| `internal` | 500 | Anything unexpected, such as a database failure; the body carries no error details |

**Idempotency.** Repeating `choose` with the same `pointIndex`, or `decisions` for a turn that already has that decision recorded, returns the current session without calling the model. This makes double-clicks and client retries safe.

## 8. Story generation

Three generators, each a function in `src/server/story/` that takes plain data and returns validated data:

| Generator | Input | Output |
| --- | --- | --- |
| Turning points | Leader name typed by the visitor | Either "not recognized", or the canonical name, a role and 2-3 turning points `{ title, year, summary }` |
| Opening scenario | Leader, chosen point | Narrative text ending with a question |
| Continuation | Leader, chosen point, all previous turns with their decisions | Narrative text; after the third decision an epilogue with a "what really happened" part and no question |

Every result except "not recognized" also names the model that produced it and its token counts.

**Fallback chain.** Each generator tries the models from `modelChain()` in order, one attempt per model, with a 15-second timeout and SDK retries off. A rate limit, another provider error, a timeout or output that fails validation counts as a failure of that model and moves on to the next. When all fail, the caller gets a distinct "LLM unavailable" error (`llm_unavailable` in the API) and nothing is saved. "Not recognized" is a valid answer, not a failure.

**Output validation.** Turning points are requested in the provider's JSON mode without a schema and validated with Zod in our code: strict JSON-schema mode proved unreliable on one of the free models. Narratives are plain text, accepted only when the model finished its answer and the text is 300-2,000 characters long. Word counts and the closing question are instructions to the model, not validated.

**Token budget.** History is sent in full — at most 3 narratives and 3 decisions — with no summarization. A turning points request measured about 600 tokens including output; a continuation with full history is expected at 1,200-2,000. The worst case (three maximum-length English narratives, plus three 600-character decisions and the leader and turning point fields at their limits written in 3-byte characters) is kept at or below an estimated 6,000 tokens by a unit test, under the 8,000 tokens-per-minute free-tier limit. Output is capped at 600 tokens for the turning points call and 700 for each narrator call.

**Reasoning.** Reasoning tokens count against the quota, so the setting is chosen per model family: low effort on `openai/gpt-oss-*`, which cannot turn reasoning off, and disabled on `qwen/*`, which has a separate limit of 1,000 output tokens per minute.

**Prompt safety.** Visitor text goes into the prompt as delimited data with angle brackets removed, so it cannot close a delimiter. Model output is rendered as plain text only.

**Accuracy.** Turning points and the epilogue's "what really happened" come from the model's own knowledge. Turning points are asked for at low temperature (0.2), limited to widely documented events, with "not recognized" as the answer when the model cannot name two such events; the epilogue runs at the narrator temperature (0.8) without that limit. There is no external fact source, and sampled answers did contain wrong years; this limit is stated in the README.

**No streaming.** Responses are returned whole. Fallback between models, validation and the atomic write are all simpler on a complete answer, and generation takes a second or two; the UI shows a pending state meanwhile.

## 9. UI

| Route | Content |
| --- | --- |
| `/` | Leader input; list of the visitor's sessions with leader, turning point, status and a resume link |
| `/s/[id]` | `choosing`: turning point cards. `active`: the story so far and a decision box. `finished`: the full story, the epilogue and a "start a new story" link |

Pages are static shells; client components load and mutate data through the API, so there is one code path for data, and a story page always draws what the server returns. Every action has a pending state, and one request is in flight at a time. A failure shows the API's own message: with a retry control for `llm_unavailable`, `internal` and network failures, without one for `unknown_leader`, `invalid_input` and `rate_limited`. A `conflict` reloads the story with a "moved on" notice, and `not_found` shows a "story not found" view. The home list and the story page say when they are loading and offer a retry when loading fails. Typed text is kept on every failure. The layout works on a phone.

## 10. Verification

- **Unit tests (Vitest):** state transitions and idempotency rules, input validation, the fallback chain against fake models (rate limit, invalid output, all fail), and an upper bound on prompt size.
- **Model smoke script:** runs the turning-points generator against the real chain for a fixed list — two famous leaders, one lesser-known, one nonsense string, one prompt-injection attempt — then plays one full story with canned decisions, and prints every generated result with its model and token counts (a "not recognized" answer has neither) for a manual fact and quality check. It can be narrowed to a single model to check each fallback on its own.
- **Manual pass on the public URL:** a full story, reload mid-story, resume from the home page, a second browser cannot open the session, an unknown name.
- `npm run verify` before every commit of a finished change.

## 11. Non-goals

Accounts and login, sharing a session by link, streaming output, external fact-checking of turning points, languages other than English, deleting sessions, IP-based rate limiting, end-to-end browser tests, analytics.

## 12. Proposals

Implemented in this order, riskiest first:

1. **`story-generation`** — fallback chain and the three generators with their prompts and schemas; unit tests with fake models; the smoke script.
2. **`game-sessions`** — database schema and migration, owner cookie, state rules, the five API routes.
3. **`play-ui`** — the two pages, session list and resume, pending and error states.

Deployment to Vercel and the final README follow as plain commits.
