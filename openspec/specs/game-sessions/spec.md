# game-sessions Specification

## Purpose
Keeps a visitor's story on the server and lets a client drive it over HTTP: create a story from a leader name, choose a turning point, submit decisions until the epilogue, and list or reopen stories later.

## Requirements

### Requirement: Story representation
Every endpoint that returns a story SHALL return the full story as JSON: `id`, `status` (`choosing`, `active` or `finished`), `leader` (`name`, `role`), `turningPoints` (each `title`, `year`, `summary`), `chosenPointIndex` (null while `choosing`), `turns` in order (each `index`, `narrative`, `decision`, with `decision` null until made), and `createdAt` and `updatedAt` as ISO 8601 timestamps. Model names and token counts SHALL NOT be returned.

#### Scenario: Story in progress
- **WHEN** a story with an opening and one recorded decision is returned
- **THEN** `turns` holds index 0 with its narrative and that decision, and index 1 with its narrative and `decision: null`
- **AND** no field names a model or token count

### Requirement: Create a story from a leader name
`POST /api/sessions` with `{ "leaderName": string }` SHALL request turning points for the trimmed name. `leaderName` SHALL be 2-80 characters after trimming, otherwise `400 invalid_input` with no model call. When the leader is recognized, the system SHALL store a new story in status `choosing` with the canonical name, role and the 2-3 turning points returned, and respond `201` with the story. The story has no turns yet. Creation is not deduplicated: each successful request stores a new story.

#### Scenario: Recognized leader
- **WHEN** a visitor posts `{ "leaderName": "  tim cook " }` and the model recognizes Tim Cook with two turning points
- **THEN** the response is `201` with a story in `choosing`, leader name "Tim Cook", those two turning points, `chosenPointIndex: null` and no turns
- **AND** the model received the name "tim cook"

### Requirement: Unknown leader is refused without storing
When the model answers that the name is not a recognizable business leader, the system SHALL respond `422 unknown_leader` and store nothing.

#### Scenario: Nonsense name
- **WHEN** a visitor posts `{ "leaderName": "asdf qwerty" }` and the model does not recognize it
- **THEN** the response is `422` with code `unknown_leader`
- **AND** no story exists afterwards for that owner

### Requirement: Story creation is rate limited per owner
Before calling a model, the system SHALL refuse to create a story with `429 rate_limited` when the requesting owner already has 10 or more stored stories created within the last 24 hours. Requests that stored nothing (unknown leader, failures) SHALL NOT count. The count is taken once, before the model call, so creations running in parallel are not counted against each other and can exceed the limit by the number of parallel requests.

#### Scenario: Eleventh story in a day
- **WHEN** an owner who created 10 stories in the last 24 hours creates another
- **THEN** the response is `429` with code `rate_limited` and no model is called

#### Scenario: Older stories do not count
- **WHEN** an owner whose 10 stories were all created more than 24 hours ago creates another
- **THEN** the story is created

### Requirement: List the owner's stories
`GET /api/sessions` SHALL return `{ "sessions": [...] }` with at most the 20 most recently updated stories of the requesting owner, most recent first. Each entry SHALL hold `id`, `status`, `leader` (`name`, `role`), `turningPoint` (`title` and `year` of the chosen point, or null while `choosing`) and `updatedAt`, and no turn text.

#### Scenario: Most recent first
- **WHEN** an owner has 25 stories and lists them
- **THEN** 20 entries are returned, ordered by `updatedAt` descending
- **AND** a story whose decision was just submitted is first

#### Scenario: Story still choosing
- **WHEN** the list includes a story in `choosing`
- **THEN** its `turningPoint` is null

### Requirement: Read one story
`GET /api/sessions/[id]` SHALL return the full story to its owner with status `200`. An id that is not a UUID SHALL get `404 not_found`, like an id that does not exist.

#### Scenario: Reload mid-story
- **WHEN** the owner reads a story in `active` with two turns
- **THEN** the response is `200` with both turns and the recorded decision

#### Scenario: Malformed id
- **WHEN** a story is requested with the id `123`
- **THEN** the response is `404` with code `not_found`

### Requirement: Choose a turning point
`POST /api/sessions/[id]/choose` with `{ "pointIndex": integer }` on a story in `choosing` SHALL write the opening scenario for that turning point, store it as turn 0, record the chosen index, set the status to `active` and respond `200` with the story. In every status, an index that is not an integer, or is outside `0..turningPoints.length-1`, SHALL get `400 invalid_input` with no model call; this check runs before the state checks.

#### Scenario: First choice
- **WHEN** the owner chooses index 1 on a story in `choosing` with two turning points
- **THEN** the response is `200` with status `active`, `chosenPointIndex: 1` and turn 0 holding the opening with `decision: null`
- **AND** the opening was written for the second turning point

#### Scenario: Index outside the story's points
- **WHEN** the owner chooses index 2 on a story with two turning points
- **THEN** the response is `400` with code `invalid_input` and no model is called

### Requirement: Repeating a choice is safe
On a story that is no longer `choosing`, a choice of the index already recorded SHALL return `200` with the current story without calling a model or changing it. A choice of any other valid index SHALL get `409 conflict`.

#### Scenario: Double click
- **WHEN** the owner chooses index 0 again on a story that is `active` with `chosenPointIndex: 0`
- **THEN** the response is `200` with the unchanged story and no model is called

#### Scenario: Different point after choosing
- **WHEN** the owner chooses index 1 on a story that is `active` with `chosenPointIndex: 0`
- **THEN** the response is `409` with code `conflict`

#### Scenario: Invalid index after choosing
- **WHEN** the owner chooses index 5 on a story that is `active` with two turning points
- **THEN** the response is `400` with code `invalid_input` and no model is called

### Requirement: Submit a decision
`POST /api/sessions/[id]/decisions` with `{ "turnIndex": integer, "decision": string }` on an `active` story whose last turn has index `turnIndex` and no decision SHALL record the trimmed decision on that turn, write the next turn from the whole story so far, store it, and respond `200` with the story. `turnIndex` SHALL be a non-negative integer, otherwise `400 invalid_input`. A decision SHALL be 1-600 characters after trimming, otherwise `400 invalid_input`.

#### Scenario: First decision
- **WHEN** the owner submits `{ "turnIndex": 0, "decision": "Cut the product line to four" }` on an `active` story with one turn
- **THEN** the response is `200` with turn 0 holding that decision and a new turn 1 with `decision: null`
- **AND** the status stays `active`

#### Scenario: Empty decision
- **WHEN** the owner submits a decision of only spaces
- **THEN** the response is `400` with code `invalid_input` and no model is called

#### Scenario: Negative turn index
- **WHEN** the owner submits `{ "turnIndex": -1, "decision": "Cut the product line to four" }`
- **THEN** the response is `400` with code `invalid_input` and no model is called

### Requirement: The third decision ends the story
The story SHALL have exactly three decisions. The third decision SHALL be answered with the epilogue as turn 3, the status SHALL become `finished`, and the epilogue's `decision` stays null. A finished story SHALL accept no further decisions.

#### Scenario: Last decision
- **WHEN** the owner submits the decision for turn 2
- **THEN** the response is `200` with status `finished` and four turns, the last one the epilogue with `decision: null`

#### Scenario: Decision on a finished story
- **WHEN** the owner submits a decision with `turnIndex: 3` on a finished story
- **THEN** the response is `409` with code `conflict` and no model is called

### Requirement: Repeating a decision is safe
A decision for a turn that already holds the same decision (compared after trimming) SHALL return `200` with the current story without calling a model or changing it, also when the story is `finished`. Any other decision for a turn that already holds one, or a `turnIndex` past the last turn, SHALL get `409 conflict`.

#### Scenario: Retry after a lost response
- **WHEN** the owner resends `{ "turnIndex": 0, "decision": "Cut the product line to four" }` after turn 1 was written
- **THEN** the response is `200` with the unchanged story and no model is called

#### Scenario: Changing a past decision
- **WHEN** the owner submits a different decision for turn 0 after turn 1 was written
- **THEN** the response is `409` with code `conflict`

#### Scenario: Turn that does not exist yet
- **WHEN** the owner submits a decision with `turnIndex: 2` on a story with two turns
- **THEN** the response is `409` with code `conflict`

### Requirement: Actions are refused in the wrong state
A decision on a story in `choosing` SHALL get `409 conflict`, with no model call and no change.

#### Scenario: Decision before choosing
- **WHEN** the owner submits a decision with `turnIndex: 0` on a story in `choosing`
- **THEN** the response is `409` with code `conflict`

### Requirement: A failed generation changes nothing
When every model in the chain fails, the system SHALL respond `503 llm_unavailable` and leave the story exactly as before the request (for creation: store nothing), so repeating the same request can succeed.

#### Scenario: Narrator down on a decision
- **WHEN** the owner submits a decision and every model fails
- **THEN** the response is `503` with code `llm_unavailable`
- **AND** reading the story shows the last turn still without a decision
- **AND** submitting the same decision again once a model answers returns `200` with the next turn

### Requirement: An action's changes are stored together or not at all
The changes of one action SHALL be stored all-or-nothing: for a choice, the chosen index, the status, `updatedAt` and turn 0; for a decision, the decision on the last turn, the next turn, and the story's status and `updatedAt`. When storing fails after the model answered, the system SHALL respond `500 internal` and leave the story exactly as before the request, so repeating the same request can succeed.

#### Scenario: Database rejects a decision's write
- **WHEN** the owner submits a decision, the model answers and the database rejects the write
- **THEN** the response is `500` with code `internal`
- **AND** reading the story shows the last turn still without a decision and no new turn
- **AND** submitting the same decision again returns `200` with the next turn

### Requirement: Concurrent actions store one result
When two requests advance the same story at once, at most one SHALL be stored. The other SHALL get the current story when it asked for the same choice or decision, and `409 conflict` otherwise; a turn SHALL never be stored twice.

#### Scenario: Two different decisions at once
- **WHEN** two requests submit different decisions for the same last turn and both models answer
- **THEN** exactly one decision and one next turn are stored
- **AND** the request whose write lost gets `409` with code `conflict`

#### Scenario: Same choice twice at once
- **WHEN** two requests choose the same index on a story in `choosing` and both models answer
- **THEN** one opening is stored and both responses are `200` with that same story

### Requirement: Errors have one shape
Every error response from the five endpoints in this spec SHALL have the body `{ "error": { "code", "message" } }`, with `message` a short English sentence for people. The codes and statuses SHALL be: `invalid_input` 400 (body not JSON or fails validation), `not_found` 404, `conflict` 409, `unknown_leader` 422, `rate_limited` 429, `llm_unavailable` 503, and `internal` 500 for anything unexpected. A 500 SHALL NOT reveal error details. Body fields other than those an endpoint names SHALL be ignored. An unsupported method on one of these paths, or a path the spec does not name, keeps the framework's default response (for example `405` or the 404 page).

When a request fails more than one check, the first failing check in this order SHALL decide the response. For an action on a story by id: (1) an id that is not a UUID, or a story that does not exist or belongs to another owner or to no owner → `404 not_found`; (2) a body that is not JSON or fails validation → `400 invalid_input`; (3) the state rules → `409 conflict` or `200` with the current story. For creation: (1) a body that is not JSON or fails validation → `400 invalid_input`; (2) the rate limit → `429 rate_limited`.

#### Scenario: Body is not JSON
- **WHEN** a request to create a story has the body `leaderName=Tim`
- **THEN** the response is `400` with `{ "error": { "code": "invalid_input", "message": … } }`

#### Scenario: Leader name too short
- **WHEN** a visitor posts `{ "leaderName": "T" }`
- **THEN** the response is `400` with code `invalid_input` and no model is called

#### Scenario: Invalid body on a missing story
- **WHEN** a request posts `{}` to `/api/sessions/123/choose`
- **THEN** the response is `404` with code `not_found`

#### Scenario: Invalid name at the rate limit
- **WHEN** an owner who created 10 stories in the last 24 hours posts `{ "leaderName": "T" }`
- **THEN** the response is `400` with code `invalid_input`

#### Scenario: Unexpected failure
- **WHEN** the database rejects a query
- **THEN** the response is `500` with code `internal` and a message that contains no error details
