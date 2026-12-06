# llm-fallback Specification

## Purpose

Runs a single LLM request across the priority-ordered chain of free-tier models, so that a rate limit or a bad answer from one model does not fail the request while another model can still answer.

## Requirements

### Requirement: Models are tried in priority order
The system SHALL attempt an LLM request on the configured models in their configured order and SHALL return the first accepted answer, together with the identifier of the model that produced it and the input and output token counts of that attempt. A model identifier is the `provider:modelId` string, for example `groq:openai/gpt-oss-120b`. A token count the provider does not report SHALL be returned as 0. Models after the one that succeeded SHALL NOT be called.

#### Scenario: First model answers
- **WHEN** a request runs on a chain of three models, the first being `groq:openai/gpt-oss-120b`, and the first model returns an accepted answer
- **THEN** the result is that answer, attributed to the model identifier `groq:openai/gpt-oss-120b`
- **AND** the second and third models are not called

#### Scenario: Later model answers
- **WHEN** the first model fails and the second model returns an accepted answer
- **THEN** the result is the second model's answer, attributed to the second model
- **AND** the third model is not called

#### Scenario: Provider reports no usage
- **WHEN** the model that answers reports no input or output token count
- **THEN** the missing count is 0 in the result

### Requirement: A failed attempt moves on to the next model
The system SHALL treat each of the following as a failure of the current model and continue with the next model in the chain: a rate-limit response, any other provider error, a timeout, an answer the caller's validation rejects, and any other error raised during the attempt (kind `unknown`). An answer the SDK cannot parse as JSON or that yields no output (`NoObjectGeneratedError`, `NoOutputGeneratedError`), and a provider's own rejection of a JSON-mode answer that is not JSON (Groq's HTTP 400 `json_validate_failed`), SHALL be classified `invalid_output`, like an answer the caller's validation rejects.

#### Scenario: Rate limit
- **WHEN** a model responds that its rate limit is reached
- **THEN** the next model in the chain is tried

#### Scenario: Provider error
- **WHEN** a model's provider returns a server error or rejects the request
- **THEN** the next model in the chain is tried

#### Scenario: Invalid answer
- **WHEN** a model returns an answer that the caller's validation rejects
- **THEN** the answer is discarded and the next model in the chain is tried

#### Scenario: Answer the SDK cannot parse
- **WHEN** a model asked for JSON returns text that is not JSON
- **THEN** the attempt is recorded with the kind `invalid_output` and the next model in the chain is tried

#### Scenario: Provider rejects non-JSON in JSON mode
- **WHEN** a Groq model asked for JSON fails with HTTP 400 `json_validate_failed`
- **THEN** the attempt is recorded with the kind `invalid_output`, not `provider_error`, and the next model in the chain is tried

#### Scenario: Unclassified error
- **WHEN** the caller's validation throws an unexpected error such as a `TypeError`
- **THEN** the attempt is recorded with the kind `unknown` and the next model in the chain is tried

### Requirement: One attempt per model
The system SHALL call each model at most once per request. It SHALL NOT retry a model that failed, and SHALL NOT wait before moving on to the next model.

#### Scenario: Failing model is not retried
- **WHEN** the first model fails with an error its provider marks as retryable
- **THEN** the first model has been called exactly once when the second model is tried

### Requirement: Each attempt is time-limited
The system SHALL abandon an attempt that has not completed within 15 seconds and SHALL count it as a failure of that model.

#### Scenario: Slow model
- **WHEN** a model has not answered 15 seconds after the attempt started
- **THEN** the attempt is aborted and the next model in the chain is tried

### Requirement: Whole-chain failure is a distinct error
When every model in the chain has failed, the system SHALL fail the request with an "LLM unavailable" error that callers can tell apart from every other error. The error SHALL list, per model in attempt order, the model identifier (`provider:modelId`) and the failure kind: `rate_limited`, `timeout`, `provider_error`, `invalid_output` or `unknown`. No partial answer SHALL be returned.

#### Scenario: Every model fails
- **WHEN** a request runs on a chain of three models, the first is rate-limited, the second times out and the third returns an invalid answer
- **THEN** the request fails with the "LLM unavailable" error
- **AND** the error lists the three models in order with the kinds `rate_limited`, `timeout` and `invalid_output`

### Requirement: Configuration errors are not reported as unavailability
When the model chain cannot be built — no chain is configured, an entry is malformed, a model is listed more than once, or the API key of a listed provider is missing — the system SHALL fail the request with a configuration error that names the missing or invalid setting, not with the "LLM unavailable" error, and SHALL NOT call any model. A request given an empty chain SHALL likewise fail with a configuration error stating that the chain is empty, before any attempt, and not with the "LLM unavailable" error.

#### Scenario: Chain is not configured
- **WHEN** a request runs while no model chain is configured
- **THEN** the request fails with an error naming the missing setting
- **AND** the error is not the "LLM unavailable" error

#### Scenario: Model listed twice
- **WHEN** the configured chain lists the same `provider:modelId` twice
- **THEN** the request fails with a configuration error naming the repeated model
- **AND** no model is called

#### Scenario: Empty chain
- **WHEN** a request runs on an empty chain
- **THEN** the request fails with an error stating that the chain is empty
- **AND** the error is not the "LLM unavailable" error

### Requirement: Reasoning is kept minimal per model family
The system SHALL request the lowest useful reasoning setting for each model so that reasoning tokens do not exhaust the free-tier quota: low reasoning effort for Groq `openai/gpt-oss-*` models, reasoning disabled for Groq `qwen/*` models, and the provider's default for every other model.

#### Scenario: Model that always reasons
- **WHEN** a request is sent to Groq model `openai/gpt-oss-120b`
- **THEN** the request asks for low reasoning effort

#### Scenario: Model whose reasoning can be disabled
- **WHEN** a request is sent to Groq model `qwen/qwen3.8-27b`
- **THEN** the request asks for reasoning to be disabled

#### Scenario: Other model
- **WHEN** a request is sent to a Google model
- **THEN** the request carries no reasoning setting

### Requirement: Failed attempts are logged without request content
The system SHALL write one server log entry per failed attempt containing the model identifier and the failure kind, plus the HTTP status when the provider returned one. A log entry SHALL NOT contain the prompt, the visitor's text or the model's answer.

#### Scenario: Rate-limited attempt is logged
- **WHEN** a model fails with a rate-limit response
- **THEN** a log entry names that model, the kind `rate_limited` and the status 429
- **AND** the entry contains no part of the prompt

#### Scenario: Rejected answer is logged without its text
- **WHEN** a model's answer is rejected by the caller's validation
- **THEN** a log entry names that model and the kind `invalid_output`
- **AND** the entry contains no part of the model's answer

#### Scenario: Unparseable answer is logged without its text
- **WHEN** a model asked for JSON returns non-JSON text and the SDK rejects it
- **THEN** a log entry names that model and the kind `invalid_output`
- **AND** the entry contains no part of the model's answer, although the SDK error carries it
