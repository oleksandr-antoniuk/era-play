# Spec review: game-sessions, round 6

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|----------|----------------|-------|----------------------------------------|----------------------|
| nit | specs/game-sessions/spec.md:45 | The list requirement names the body but not the status code. Every other success path states its status. | It will not bite: `Response.json` defaults to 200. A reader looking for the status to assert on will not find it. | "`GET /api/sessions` SHALL respond `200` with `{ \"sessions\": [...] }` …" |
| nit | proposal.md:14 | The proposal lists six error codes. The spec also defines `internal` 500. | No implementation changes, because the spec and design decision 8 both define it. The proposal's code list is incomplete. | Add the internal error to the error-code bullet. |

## Verdict

Ready to implement. These checks found nothing above nit:
- every Requirement has a falsifiable Scenario
- failure paths are specified: model chain down, write rejected after the model answered, lost race, malformed id or cookie
- the check order is fixed
- the generator contracts match `src/server/story/generate.ts` and `rules.ts`, per the grounding
- every Requirement maps to a task in `tasks.md`
- the specs do not conflict with the unarchived `story-generation` specs: continuation takes 1-2 turns, the epilogue takes 3, and limits are 2-80 and 1-600
