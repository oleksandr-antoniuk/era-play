# Spec review: story-generation, round 6

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|----------|----------------|-------|----------------------------------------|----------------------|
| minor | specs/llm-fallback/spec.md:27 | The spec does not say which failure kind an answer the SDK rejects gets (non-JSON text → `NoObjectGeneratedError`, no output → `NoOutputGeneratedError`). Design decision 1 says `invalid_output`. The task 1.2 classifier tests do not cover these errors. | Those errors can fall through to `unknown`, and the "Not JSON" scenario still passes. The failures list and the logs then report the wrong kind for the most common invalid JSON-mode answer. | State in the spec that these count as `invalid_output`. Add the two SDK errors to the task 1.2 classifier tests. |
| minor | specs/llm-fallback/spec.md:96 | The rule that logs contain no answer text is tested only when `parse` rejects the answer. On the SDK path the answer appears in `NoObjectGeneratedError.text` and in the message of its `JSONParseError` cause (`JSON parsing failed: Text: …`). | Logging the error object leaks the answer, and no test catches it. | Extend the task 1.4 log test with a JSON-mode non-JSON answer that contains the marker. |
| nit | specs/llm-fallback/spec.md:81 | The spec uses the prefix `openai/gpt-oss-*`. The design uses `openai/gpt-oss*`. | No real model id is affected. | Use the same prefix in both. |

## Verdict

Ready to implement. No blockers or majors remain. The two minors are small task and spec clarifications about failure kinds and log hygiene on the SDK parse-error path. They can be fixed alongside tasks 1.2 and 1.4.
