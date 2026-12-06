# anonymous-owner Specification

## Purpose
Ties a browser to the stories it created without accounts: an anonymous owner id kept in a cookie decides which stories a request may see and change.

## Requirements

### Requirement: Owner cookie is issued with the first story
When a request creates a story and carries no valid owner cookie, the system SHALL generate a new random UUID as the owner id, store the story under it, and set it in the response as the cookie `era_owner` with `HttpOnly`, `SameSite=Lax`, `Path=/` and a max age of 365 days, plus `Secure` when the request was made over HTTPS. A request that already carries a valid owner cookie SHALL keep that owner id and SHALL NOT receive a new cookie. Concurrent creations without a valid owner cookie each get their own owner id; the browser keeps only the last cookie, so a client SHALL NOT send a second creation while one is pending.

#### Scenario: First story in a new browser
- **WHEN** a request without an `era_owner` cookie creates a story successfully
- **THEN** the response sets `era_owner` to a UUID with `HttpOnly`, `SameSite=Lax`, `Path=/` and a max age of 31,536,000 seconds
- **AND** the new story belongs to that UUID

#### Scenario: Returning browser
- **WHEN** a request whose `era_owner` cookie holds a valid UUID creates a story
- **THEN** the story belongs to that UUID
- **AND** the response sets no cookie

#### Scenario: Concurrent first creations
- **WHEN** two requests without an `era_owner` cookie create stories at the same time
- **THEN** each story belongs to its own new UUID and each response sets `era_owner` to that UUID

#### Scenario: HTTPS request
- **WHEN** a request over HTTPS without an owner cookie creates a story
- **THEN** the cookie is also marked `Secure`

### Requirement: No cookie without a stored story
The system SHALL set the owner cookie only in a response that stored a new story. A failed creation (invalid input, unknown leader, rate limited, narrator unavailable) and every other endpoint SHALL NOT set it.

#### Scenario: Unknown leader in a new browser
- **WHEN** a request without an owner cookie asks to create a story for a name the model does not recognize
- **THEN** the response is the unknown-leader error and sets no cookie

#### Scenario: Listing in a new browser
- **WHEN** a request without an owner cookie lists stories
- **THEN** the response sets no cookie

### Requirement: Malformed owner cookie counts as absent
An `era_owner` value that is not a UUID SHALL be treated exactly as a missing cookie: it identifies no owner, and creating a story replaces it with a newly generated owner id.

#### Scenario: Tampered cookie on create
- **WHEN** a request whose `era_owner` cookie is `not-a-uuid` creates a story
- **THEN** the story belongs to a newly generated UUID and the response sets the cookie to it

#### Scenario: Tampered cookie on read
- **WHEN** a request whose `era_owner` cookie is `not-a-uuid` reads any story by id
- **THEN** the response is `404 not_found`

### Requirement: A story is visible only to its owner
Reading a story, choosing its turning point and submitting a decision SHALL succeed only for the owner id the story was created under. For any other request — a different owner id, no owner cookie or a malformed one — the system SHALL respond `404 not_found` exactly as for an id that does not exist, SHALL NOT call a model and SHALL NOT change the story. Listing SHALL return only the requester's own stories.

#### Scenario: Another browser opens the link
- **WHEN** browser B requests a story created by browser A
- **THEN** the response is `404 not_found` with the same body as for a nonexistent id

#### Scenario: Another browser tries to act
- **WHEN** browser B submits a decision or chooses a turning point on browser A's story
- **THEN** the response is `404 not_found`, no model is called and the story is unchanged

#### Scenario: Lists are separate
- **WHEN** browsers A and B each created one story and browser A lists its stories
- **THEN** only browser A's story is listed

#### Scenario: No cookie at all
- **WHEN** a request without an owner cookie lists stories
- **THEN** the result is an empty list
