## 2026-06-06 · Exercise 3 plan & build
- Goal: Register for an event feature (Slice 2)
- Autonomy: Checkpointed autonomy (agent works alone within one step of the plan; stops at agreed boundaries)
- Checkpoints:
  - Plan review before any code is written
  - `npm test` must be green before each commit
  - A permission prompt required for everything in "Always ask before"
  - Manual review of every diff before committing

# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->

### Session 1 - 2026-06-06
- Successfully completed Exercise 1: MCP server from scratch.
- Configured Exercise 2: Structured SPEC.md and project setup files.

### Session 2 - 2026-06-06 · Exercise 3 plan & build
- Goal: Register for an event feature (Slice 2) plan and implementation
- Delegated: Generated implementation plan via Gemini CLI.
- Checkpoints: Plan reviewed and approved (service-layer rule enforcement and 401/409 separation verified).
- Went wrong: None so far.
- Changed by hand: None.

## 2026-12-11 - Exercise 4 deployment and readiness
- Goal: Deploy Club Events with local authentication, GitHub OAuth, Gemini and persistent PostgreSQL storage.
- Delegated: Authentication code, model integration, automated tests and debugging with ChatGPT.
- Checkpoints: Reviewed changes, ran tests, checked GitHub Actions, Render deployment and Neon database records.
- Went wrong: The initial model request on Render returned fallback content instead of an AI suggestion. The first UI integration command also failed because the HTML structure did not match.
- Changed by hand: Configured environment variables, tested GitHub login, created a persistence test account and collected UI screenshots.
- Results: 104 automated tests passed, service coverage reached 100%, and overall line coverage was 80.47%.

## 2026-12-12 - Exercise 5 peer review, Pass A
- Goal: Find security issues in my peer's project.
- Delegated: Read-only security review using Gemini CLI.
- Checkpoints: Reviewed the cited source code and checked the evidence.
- Went wrong: The agent reported a possible account takeover without demonstrating it.
- Changed by hand: No changes to the peer's source code.
- Results: 1 false positive, 0 confirmed, 0 unsure.
- Precision: 0%.

## 2026-12-12 - Exercise 5 peer review, Pass B
- Goal: Perform an independent review with a different prompt.
- Delegated: Review authorization, booking rules, MCP and model security using Gemini CLI.
- Checkpoints: Used a fresh session and reviewed the reported findings.
- Went wrong: The session reached an API quota limit. The review continued after retrying.
- Changed by hand: No changes to the peer's source code.
- Results: 1 confirmed, 1 false positive, 1 unsure.
- Precision: 50%.

## 2026-12-12/13 - Exercise 5 verification and documentation
- Goal: Verify the findings and prepare REVIEW.md.
- Delegated: Code explanation, test guidance and documentation support with ChatGPT.
- Checkpoints: Checked the source code, local Docker application, booking ownership, model fallback, UI, cookies and dependencies.
- Went wrong: Some agent findings could not be reproduced or depended on configuration.
- Changed by hand: Ran local tests, inspected browser behaviour, approved verdicts and prepared the review report.
- Results: Five findings recorded, including one additional MCP boundary concern.
- No changes were made to the peer's source code.
