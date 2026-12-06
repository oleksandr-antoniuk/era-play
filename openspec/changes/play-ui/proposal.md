# Proposal

## Why

The game is fully playable over the API from `game-sessions`, but a visitor has nothing to open: the home page is a static title. This change adds the two pages that let a person play a story from start to epilogue in a browser and come back to it later, which is the last piece the challenge needs before deployment.

## What Changes

- **Home page (`/`)**: an input for a leader's name that starts a story and opens it, and below it the list of this browser's stories (leader, chosen turning point, status) with a link to continue or reread each. A browser with no stories sees only the input.
- **Story page (`/s/[id]`)**, drawn from the story's status:
  - `choosing`: the 2-3 turning points as cards (title, year, summary); picking one starts the story.
  - `active`: the story so far — each narrator turn followed by the visitor's decision — and a box to type the next decision, with the 600-character limit visible.
  - `finished`: the whole story with the epilogue, read-only, and a link to start a new story.
- **Resume**: reloading the story page, or opening a story from the home list, shows it exactly where it stopped, because the page always draws what the server returns.
- **Pending states**: while a request is waiting for the narrator, the control that started it is disabled and says so; a second submit is not possible.
- **Errors**: every error code of the API has a readable message in place, and typed text is never lost on a failure:
  - narrator unavailable, an unexpected error or a network failure: the message with a retry that repeats the same request;
  - unknown leader, invalid input, daily limit reached: the message next to the input, no retry button;
  - conflict (the story moved on elsewhere, for example in another tab): the page reloads the story from the server;
  - not found: a "story not found" view with a link to the home page.
- **Input limits checked before sending**: a leader name of 2-80 characters and a decision of 1-600 characters, the same limits the server enforces.
- **Phone layout**: both pages are usable at a 360 px wide screen.
- Narrator text and visitor text are rendered as plain text only.

## Non-goals

- Streaming narrator text, optimistic updates or background polling: each action waits for its whole response.
- Keeping an unsent draft across a page reload.
- Deleting, renaming or sharing stories; paging the story list beyond the 20 the API returns.
- Showing which model wrote a turn, or token counts.
- Accounts, languages other than English, a theme switcher, analytics.
- Component tests and end-to-end browser tests: only pure client logic is unit tested; the pages are checked by hand.
- Any change to the API, the database or the owner cookie.

## Capabilities

### New Capabilities

- `play-ui`: the visitor-facing pages — starting a story from the home page, listing and reopening stories, the story page in each status, pending states, and what the visitor sees for each API error.

### Modified Capabilities

None. (`game-sessions` and `anonymous-owner` are used as specified.)

## Impact

- **Routes (changed):** `/` — replaces the static title page with the leader input and the story list.
- **Routes (new):** `/s/[id]` — the story page.
- **API routes, database tables, environment variables, cookies:** none added or changed. The pages call the five existing `/api/sessions` endpoints.
- **Code:** `src/app/page.tsx` rewritten; new `src/app/s/[id]/page.tsx`; client components and a small typed API client for the five endpoints, reusing the response types and input limits already defined on the server instead of restating them; unit tests for the pure client logic (mapping an error code to its message and retry behaviour).
- **Dependencies:** none added.
- **Docs:** `docs/spec.md` section 9 aligned with this change; layout in `CLAUDE.md` and `README.md`.
