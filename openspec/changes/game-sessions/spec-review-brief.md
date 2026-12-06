# Spec review brief — game-sessions

Carried-over knowledge for `/spec-review-loop`. Every reviewer reads this file and obeys it.

## KNOWN CONTEXT

Facts already established. Reviewers must not re-derive or re-report these.

- `docs/spec.md` already says 1-3 turning points (sections 2, 5 and 8); only its section 7 needs edits (the `rate_limited` row, the `internal` code, non-UUID id → 404).
- Leader-name limits come from `typedNameSchema` in `src/server/story/rules.ts`: 2-80 characters after trimming (`TYPED_NAME_MIN`, `LEADER_NAME_MAX`); decisions 1-600 (`DECISION_MAX`).
- Check order is fixed in the spec ('Errors have one shape'): story actions 404 → 400 → state; creation 400 → 429. `readJson` returns `undefined` on a non-JSON body so the service alone enforces that order.
- The `Secure` cookie flag is verified by the cookie options builder unit test (task 3.2), not by the manual pass.
- Concurrent first creations without a cookie orphan all but the last story; this is an accepted design Risk, and the client must not send a second create while one is pending (anonymous-owner spec).
- Atomicity of an action's writes is in the spec ('An action's changes are stored together or not at all'); design decision 5 gives the batches. A failed write after the model answered is `500 internal` with the story unchanged.
- The rate-limit overshoot under parallel creations is accepted and stated in the spec requirement itself (design decision 6).
- Unknown body fields are ignored ('Errors have one shape'); this matches Zod's default `z.object` behaviour (strips unknown keys).
- The `{ error: { code, message } }` shape covers only the five endpoints; unsupported methods and unnamed paths keep Next.js's default 405 / 404 responses ('Errors have one shape').
- `updatedAt` advances on a choice and on a decision ('An action's changes are stored together or not at all'; design decisions 2 and 5).

## REJECTED BY FIXER

Findings the fixer declined. A reviewer re-raises one only with a new argument, by setting
`disputes` to its id — which stops the loop for an owner decision.

| round | id | anchor | reason |
|-------|----|--------|--------|
|       |    |        |        |

## DO NOT REPORT

Rejected by the owner. Only the owner adds rows here.

| round | finding | file | why rejected |
|-------|---------|------|--------------|
|       |         |      |              |
