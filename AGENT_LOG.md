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
