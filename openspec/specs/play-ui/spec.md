# play-ui Specification

## Purpose
Lets a visitor play a story in a browser: start one from a leader's name, pick a turning point, type decisions until the epilogue, and come back to any of their stories later. Covers what the two pages show in each state and for each failure.

## Requirements

### Requirement: Start a story from the home page
The home page (`/`) SHALL show a labelled input for a leader's name and a submit control. Submitting a valid name SHALL request a new story and, when it is created, open that story's page at `/s/<id>`.

#### Scenario: Recognized leader
- **WHEN** a visitor types "Tim Cook" and submits, and the story is created
- **THEN** the browser shows `/s/<id>` of the new story with its turning points

#### Scenario: Submitting with the keyboard
- **WHEN** a visitor types a valid name and presses Enter in the input
- **THEN** the story is requested exactly as with the submit control

#### Scenario: Returning to the home page
- **WHEN** a visitor follows "start a new story" from a finished story, or goes Back after creating a story
- **THEN** the name input is empty and usable, no pending status or earlier message is shown, and the story list is loaded again

### Requirement: Leader name is checked before sending
The home page SHALL send a name only when it is 2-80 characters after trimming. Otherwise it SHALL send nothing and show a message next to the input stating the allowed length, replacing any message and retry control left by an earlier failed request. The input SHALL accept text longer than 80 characters without cutting it. The message SHALL go away when the visitor edits the name.

#### Scenario: Name too short
- **WHEN** a visitor submits "T"
- **THEN** no request is sent and a message next to the input says the name must be 2-80 characters

#### Scenario: Only spaces
- **WHEN** a visitor submits a name of only spaces
- **THEN** no request is sent and the same message is shown

#### Scenario: Name too long
- **WHEN** a visitor pastes a name of 81 characters and submits
- **THEN** the input holds all 81 characters, no request is sent and the same message is shown

#### Scenario: Editing clears the length message
- **WHEN** the length message is shown and the visitor types in the input
- **THEN** the message is gone

#### Scenario: Length check after a failed request
- **WHEN** a create request has failed with `503 llm_unavailable` and its message and retry control are shown, and the visitor changes the name to "T" and submits
- **THEN** no request is sent, only the length message is shown next to the input, and no retry control is offered

### Requirement: Home page lists the browser's stories
Below the input the home page SHALL list the stories the API returns for this browser, in the order returned. Each entry SHALL show the leader's name, the chosen turning point's title and year (or that a turning point is not chosen yet), and the status in words, and SHALL link to `/s/<id>`. When there are no stories the list and its heading SHALL NOT be shown.

#### Scenario: Stories in different states
- **WHEN** a visitor with one finished story and one story still in `choosing` opens the home page
- **THEN** both are listed, most recently updated first
- **AND** the finished one shows its turning point's title and year and reads as finished
- **AND** the other says a turning point is not chosen yet

#### Scenario: New browser
- **WHEN** a visitor with no stories opens the home page
- **THEN** only the title, the introduction and the name input are shown

### Requirement: Story list load is visible and retryable
While the story list is loading and no list is on screen the home page SHALL say so in the list's place. When the home page is shown again it SHALL load the list again, keeping a list it already shows until the response replaces it. When loading fails it SHALL show a message and a retry control there that loads the list again, replacing a list it showed. Only the response to the latest list load SHALL be drawn, and a response that arrives after the visitor left the home page SHALL NOT be drawn. The name input SHALL stay usable in both cases.

#### Scenario: List fails to load
- **WHEN** the list request fails with a network error
- **THEN** the list's place shows a message with a retry control
- **AND** the visitor can still start a new story

#### Scenario: Retry succeeds
- **WHEN** the visitor uses the retry control and the list request succeeds
- **THEN** the stories are listed and the message is gone

#### Scenario: List fails to load again on return
- **WHEN** the home page shows a list, the visitor opens a story and goes Back, and the list request then fails
- **THEN** the list is replaced by a message with a retry control

#### Scenario: List fails after the visitor left
- **WHEN** a list request is still in flight when the visitor opens a story, and it fails while the story page is shown
- **THEN** going Back to the home page shows no failure message before the new list response arrives

### Requirement: Story page shows the story as the server has it
The story page (`/s/<id>`) SHALL load the story from the API on every open and draw it from the response, so a reload or a visit from the home list resumes the story where it stopped. Above the story it SHALL show the leader's name and role and a link to the home page. While loading a story it does not show yet, it SHALL say so; when the visitor comes back to the page it SHALL load the story again, keeping a story it already shows until the response replaces it. When loading fails for a reason other than "not found" it SHALL show a message and a retry control that loads the story again.

#### Scenario: Reload mid-story
- **WHEN** a visitor reloads the page of an `active` story with two turns and one decision
- **THEN** both narrator turns and the decision are shown, followed by an empty decision box

#### Scenario: Story fails to load
- **WHEN** the story request fails with a network error or a `500`
- **THEN** a message and a retry control are shown instead of the story

#### Scenario: Returning to a story page
- **WHEN** a visitor leaves a story page that showed a failure message or the moved-on notice and comes back to it with Back or a link
- **THEN** the story is loaded again and neither the message nor the notice is shown

### Requirement: Missing story has its own view
When the API answers `not_found` — on loading the story or on any action — the story page SHALL show a "story not found" view with a link to the home page, and no retry control.

#### Scenario: Another browser opens the link
- **WHEN** a browser that does not own the story opens `/s/<id>`
- **THEN** the "story not found" view with a link to the home page is shown

#### Scenario: Malformed id
- **WHEN** a visitor opens `/s/123`
- **THEN** the same "story not found" view is shown

#### Scenario: Story lost during an action
- **WHEN** the owner cookie is cleared while a story page is open and the visitor then submits a decision
- **THEN** the "story not found" view with a link to the home page is shown, with no retry control

### Requirement: Choosing a turning point
For a story in `choosing` the story page SHALL show each turning point as a card with its title, year and summary. Activating a card SHALL request that choice; when the response arrives the page SHALL show the story it returns.

#### Scenario: Picking a card
- **WHEN** a visitor activates the second of three cards and the request succeeds
- **THEN** the cards are replaced by the chosen turning point's title and year, the opening scenario and an empty decision box

### Requirement: Playing an active story
For an `active` story the story page SHALL show the chosen turning point's title and year, then every turn in order — the narrator's text followed by the visitor's decision where one is recorded — and after the last turn a labelled decision box with a submit control. A successful submit SHALL show the story the response returns and clear the box.

#### Scenario: First decision
- **WHEN** a visitor types a decision under the opening scenario and submits, and the request succeeds
- **THEN** the page shows the opening, that decision, the next narrator turn and an empty decision box

### Requirement: Decision is checked before sending
The decision box SHALL show how many of the 600 allowed characters are used, counted after trimming. The page SHALL send a decision only when it is 1-600 characters after trimming; otherwise the submit control SHALL be disabled, and a decision over the limit SHALL be marked as too long.

#### Scenario: Empty box
- **WHEN** the decision box is empty or holds only spaces
- **THEN** the submit control is disabled

#### Scenario: Too long
- **WHEN** the box holds 640 characters
- **THEN** the counter shows 640 of 600, the text is marked as too long and the submit control is disabled

### Requirement: Finished story is read-only
For a `finished` story the story page SHALL show all four narrator turns with the three decisions, the last turn labelled as the epilogue, no decision box, and a link to the home page to start a new story.

#### Scenario: Third decision
- **WHEN** a visitor submits the third decision and the request succeeds
- **THEN** the epilogue appears, the decision box is gone and a "start a new story" link is shown

#### Scenario: Reopening a finished story
- **WHEN** a visitor opens a finished story from the home list
- **THEN** the whole story is shown with no decision box

### Requirement: One request at a time with a visible pending state
From sending a create, choose or decision request until its response, the page SHALL disable the name input and submit control, every turning point card, or the decision box and submit control respectively, and SHALL say in place that the narrator is working. A second request SHALL NOT be sent while one is pending.

#### Scenario: Waiting for the next turn
- **WHEN** a visitor submits a decision and the response has not arrived
- **THEN** the decision box and its submit control are disabled and a message says the narrator is writing

#### Scenario: Double click on a card
- **WHEN** a visitor clicks a turning point card twice in a row
- **THEN** one choose request is sent

### Requirement: A response for a page the visitor left is dropped
When a create, choose or decision response arrives after the visitor left the page that sent it, that page SHALL NOT navigate and SHALL NOT show a message or pending state for it when the visitor comes back. A story created this way SHALL appear only in the home list; a choose or decision stored this way appears when the story page loads the story again.

#### Scenario: Opening a listed story while a story is being created
- **WHEN** a visitor submits a name, opens a story from the list before the response arrives, and the create then succeeds
- **THEN** the browser stays on the story the visitor opened
- **AND** going Back to the home page shows an empty, usable name input with no status or message, and the new story in the list

### Requirement: Failures that may pass on a retry
When a create, choose or decision request fails with `llm_unavailable` or `internal`, or gets no API error at all (network failure or a response that is not the API's JSON), the page SHALL show a message next to the control that sent it and a retry control, and SHALL leave that control usable again. The retry control SHALL send the request that failed with the same body, even when the visitor has edited the typed text since.

#### Scenario: Narrator unavailable on a decision
- **WHEN** a visitor submits a decision and the response is `503 llm_unavailable`
- **THEN** the API's message and a retry control are shown under the decision box, which still holds the typed text
- **AND** using the retry control sends the same `turnIndex` and decision again

#### Scenario: Connection lost after the turn was stored
- **WHEN** a decision request fails with a network error although the server stored the next turn, and the visitor retries
- **THEN** the page shows the story with that next turn, once

#### Scenario: Text edited before a retry
- **WHEN** a decision request fails with `503 llm_unavailable`, the visitor edits the text in the decision box and uses the retry control, and the request succeeds
- **THEN** the decision that failed is the one sent and recorded, and the decision box is emptied

### Requirement: Failures that need different input
When a create request fails with `unknown_leader`, `invalid_input` or `rate_limited`, or a choose or decision request fails with `invalid_input`, the page SHALL show a message next to the control that sent it, offer no retry control, and leave the control usable again.

#### Scenario: Unknown leader
- **WHEN** a visitor submits "asdf qwerty" and the response is `422 unknown_leader`
- **THEN** a message next to the input says the name is not a recognized business leader, the input still holds "asdf qwerty" and can be edited and submitted again

#### Scenario: Daily limit
- **WHEN** a create request is answered `429 rate_limited`
- **THEN** the API's message is shown next to the input with no retry control

### Requirement: Conflict shows the current story
When a choose or decision request fails with `conflict`, the story page SHALL load the story again and show it as the server now has it, with a notice that the story has moved on. The page SHALL say the story is loading until that load answers. The notice SHALL stay until the next successful choose or decision, or until the visitor leaves the page. When that load fails, the rules for a failed story load apply, and a successful retry of it still shows the notice.

#### Scenario: Story advanced in another tab
- **WHEN** a visitor submits a decision for a turn that another tab already answered differently
- **THEN** the page shows the story with the other tab's decision and the turn that followed it, and a notice that the story has moved on

#### Scenario: Notice clears after the next decision
- **WHEN** the moved-on notice is shown and the visitor submits a decision that succeeds
- **THEN** the page shows the next turn and the notice is gone

#### Scenario: Conflict reload fails
- **WHEN** a decision fails with `conflict` and the load of the story that follows fails
- **THEN** the page says the story is loading until that load answers, then shows the failed-load message and a retry control; when the retry succeeds, the page shows the story with the moved-on notice

### Requirement: Error messages come from the API
For a failure that carries an API error the page SHALL show that error's `message`, except that a `conflict` on a choose or decision shows the moved-on notice instead and a `not_found` on the story page shows the "story not found" view. For a failure with no API error it SHALL show its own message saying the server could not be reached and to try again. A message SHALL disappear when the visitor sends the next request from the same control, submits a name that fails the length check, or leaves the page.

#### Scenario: API message shown
- **WHEN** a request fails with `{ "error": { "code": "llm_unavailable", "message": "The narrator is unavailable right now. Please try again." } }`
- **THEN** exactly that sentence is shown

#### Scenario: No connection
- **WHEN** a request fails because the browser is offline
- **THEN** the page says the server could not be reached and offers a retry

### Requirement: Typed text survives a failure
A failed request SHALL leave the text the visitor typed in the name input or the decision box unchanged, whatever the failure. Text that was not sent is not promised to survive leaving the page: a reload loses it, and a successful create empties the name input.

#### Scenario: Decision kept after an error
- **WHEN** a decision request fails with `500 internal`
- **THEN** the decision box still holds the full text that was submitted

### Requirement: Story text is shown as plain text
Narrator text, decisions, leader names and roles, and turning point fields SHALL be shown as plain text with their line breaks kept. Markup in them SHALL appear as the characters typed and SHALL NOT be interpreted.

#### Scenario: Markup in a decision
- **WHEN** a recorded decision is `<b>fire everyone</b>`
- **THEN** the page shows those characters literally, not bold text

#### Scenario: Paragraphs in a narrative
- **WHEN** a narrator turn contains two paragraphs separated by a blank line
- **THEN** the page shows two paragraphs

### Requirement: Pages work on a phone
Both pages SHALL be usable at a viewport 360 px wide: no horizontal scrolling, story text and form controls at least 16 px and no text below 14 px (so text is readable and a focused control does not zoom the page), and every control reachable and operable by touch.

#### Scenario: Story page on a narrow screen
- **WHEN** an `active` story is opened at a 360 px wide viewport
- **THEN** the turns, the decision box and its submit control fit the width with no horizontal scrollbar
