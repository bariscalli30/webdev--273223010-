
# Review of TU Sofia Lab Booking

- Reviewer: Batin Baris Calli
- Project owner: Ahmet Atalay
- Repository: https://github.com/anka190314/webdevAhmetAtalay--273223011-
- Reviewed commit: 65a699d
- Review dates: 2026-12-12 and 2026-12-13

## Review environment

The project was reviewed in a separate GitHub Codespace.

- Node.js: v22.24.0
- Docker: 29.10.1
- Database: Local PostgreSQL 17
- Application port: 3000
- Model API key: Not configured in the application

All runtime tests were performed on the local Docker copy.
Only test accounts and temporary database records were used.
No source files in the peer's repository were changed.
No changes were pushed to the peer's repository.

## Findings

| ID | Title | Severity | Location | Source | Verdict | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Missing Google ID token signature verification | high | src/services/googleAuth.js:34-70; src/routes/auth.js:64-98 | pass A | false positive | The missing signature check exists, but the ID token comes directly from Google's HTTPS token endpoint, not from user input. State and PKCE checks are present. OpenID Connect section 3.1.3.7 allows TLS server validation in this flow. The claimed account takeover was not demonstrated. |
| R2 | Missing rate limiting | medium | src/app.js:32-49; src/routes/auth.js:21-38; src/routes/labs.js:75-92 | pass B | confirmed | No application-level rate-limiting middleware is configured for login or booking requests. This was confirmed by reading the middleware and route definitions. No load or brute-force test was performed. |
| R3 | Prompt injection risk in AI search | low | src/services/search.js:60-70, 97-146 | pass B | unsure | User input is inserted directly into the model prompt. Model output is checked against lab IDs, dates and slots. A harmful prompt injection result was not reproduced. |
| R4 | Insecure session cookie configuration | low | src/app.js:35-44; Dockerfile | pass B | false positive | The Secure flag depends on NODE_ENV. The Dockerfile sets NODE_ENV=production. In the local development environment, HttpOnly was enabled, SameSite was Lax and Secure was disabled as expected. No insecure production cookie was demonstrated. |
| R5 | Inconsistent error handling at the MCP boundary | low | mcp-server/server.js:233-238; src/app.js:66-73 | follow-up review | unsure | The MCP interface returns err.message for unexpected errors, while the HTTP interface returns a generic error. The difference in boundary error handling exists, but sensitive information disclosure was not reproduced. |

OpenID Connect reference for R1:
https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation

The severity of R1 represents the potential impact claimed
by the agent, not a confirmed account takeover.

The findings are based on the reviewed commit.
They do not represent a complete security audit.

## Suggested improvements

### R2 - Rate limiting

Add appropriate rate limits to login and booking endpoints.
Include automated tests for the configured limits.

### R3 - AI prompt handling

Separate user data from model instructions.
Continue validating model output against application rules
and real database records.

### R5 - Layering and boundary handling

Use consistent error handling at the HTTP and MCP boundaries.
Return safe messages for unexpected internal failures.

## Precision per pass

### Pass A

Tool: Gemini CLI
Model: gemini-3.5-flash-lite
Prompt: Skeptical security reviewer.

The agent was asked to identify security problems,
provide file and line numbers, suggest severity,
and distinguish evidence from suspicion.

- Confirmed: 0
- False positive: 1
- Unsure: 0
- Total findings: 1

Precision = 0 / (0 + 1) = 0.00 (0%).

### Pass B

Tool: Gemini CLI
Model: gemini-3.5-flash-lite
Prompt: Independent adversarial code reviewer.

This was a separate session with a different prompt
covering authentication, booking ownership, concurrency,
input validation, MCP, AI privacy and test quality.

- Confirmed: 1
- False positive: 1
- Unsure: 1
- Total findings: 3

Precision = 1 / (1 + 1) = 0.50 (50%).

The unsure finding is excluded from the precision formula.

### Comparison

- Findings in both passes: None.
- Only Pass A: A1 (R1).
- Only Pass B: B1 (R2), B2 (R3), B3 (R4).
- Follow-up review: R5.

R5 is not included in the agent precision calculations.

The first pass reported a possible authentication problem.
The second pass reported different problems.

The second review was interrupted by an API quota error.
It was completed in the same session after retrying.

This shows why agent findings need independent verification.

## Authorization checks

Two different student accounts were used in the local
test environment.

| Test | Expected | Actual |
| --- | --- | --- |
| Login with both accounts | 200 | 200 |
| Create a booking as its owner | 201 | 201 |
| Cancel another student's booking | 403 | 403 |
| Booking remains after unauthorized cancellation | true | true |
| Cancel own booking | 204 | 204 |

The ownership check is implemented in:

src/services/bookingService.js:132-141

The HTTP route uses the authenticated session user ID
when calling the booking service.

The local test confirmed that another student could
not cancel the owner's booking.

Staff authorization was also reviewed in:

- src/routes/staff.js:26-76
- src/services/labService.js:42-66

The service checks the staff role before adding
workstations or returning lab usage information.

The staff checks were inspected in the source code,
but were not independently tested at runtime.

No booking ownership vulnerability was confirmed.

## MCP review

The MCP server exposes six tools:

- find_lecture
- get_timetable
- free_workstations
- my_bookings
- book_slot
- lab_usage

The first two tools return course reference information.

The four application tools use MCP_TOKEN to resolve
the authenticated user.

Relevant code:

mcp-server/server.js:200-238

The booking and lab usage tools call the same service
functions as the web application.

The SQL search found database queries in the MCP test
file, but not direct SQL in the reviewed tool handlers.

Tokens are generated using random bytes and stored
as SHA-256 hashes.

Relevant code:

src/services/tokenService.js:5-18

The booking tool uses the resolved token owner's ID
rather than a caller-supplied user ID.

The lab_usage tool uses the service-level staff check.

Existing MCP tests cover:

- Missing and unknown tokens.
- Booking with a valid token.
- Booking conflicts.
- Available workstations.
- Access to the token owner's bookings.
- Staff and student permissions.

These tests were inspected but were not independently
executed during this review.

No MCP authorization bypass was confirmed.

R5 records a possible error-handling boundary issue.

## Model feature review

The AI search feature uses Gemini to suggest a lab,
date and time slot.

The model receives:

- The sentence entered by the user.
- Today's date.
- Available lab IDs and names.
- Instructions for the expected output.

Relevant code:

src/services/search.js:5-34, 51-70

The application does not automatically include passwords,
session cookies or user account details in the prompt.

However, a user could manually type personal information
into the search field.

The model output is checked against the available labs,
date constraints and valid slot numbers.

### Fallback test

The local application was started without GEMINI_API_KEY.

A request was sent to POST /api/search using an
authenticated test account.

Result: HTTP 200.

The response was:

"Could not understand the request, please choose the day
and time yourself"

The same fallback was tested in the browser.

The manual booking controls remained available.

### Log review

A unique test sentence containing Lab5ReviewFallbackTest
was submitted to the local AI search endpoint.

The Docker logs were checked for this marker.

Result: Review input not found in logs.

This verifies the tested missing-key fallback path only.
It does not prove that user input is never logged when
a real model request is made.

No real Gemini API request was sent by the peer application.

## UI and accessibility review

Three items from docs/UI.md were checked in the browser.

| Checklist item | Test | Result |
| --- | --- | --- |
| Responsive layout | Booking interface viewed at 380 px | No visible overlap or horizontal overflow in the inspected area |
| Visible keyboard focus | Used Tab to focus Sign Out | Visible blue focus outline |
| Model failure state | Used AI search without an API key | Readable fallback message; manual controls remained available |

No UI or accessibility defect was confirmed in these
three checks.

Other screen sizes, complete keyboard navigation,
contrast and the remaining checklist items were not
independently verified.

## Manual review

### Test quality

The repository contains tests in 12 test files.

The booking tests include:

- Invalid dates and slots.
- Weekend bookings.
- Duplicate bookings.
- Booking ownership.
- Missing bookings and workstations.
- Upcoming bookings for the correct user.

The search tests include missing keys, model timeouts,
invalid model responses and fallback behaviour.

The test suite was inspected but the complete suite
and its coverage gate were not independently run.

A passing runtime test was separately performed for
booking ownership and the missing-key model fallback.

### Application layers

The booking request follows this structure:

1. public/lab.html sends POST /api/bookings.
2. src/routes/labs.js:75-92 checks authentication
   and calls the booking service.
3. src/services/bookingService.js:112-130 validates
   the date, slot and workstation.
4. src/db/bookings.js:28-35 performs the database insert.
5. The result is returned to the browser.

The browser reloads the slot data after booking or
cancellation.

The booking rules are placed in the service layer.

The inspected database operations use parameterized SQL.
No SQL injection was identified in these operations.

### Dependencies

Command: npm audit

Result: found 0 vulnerabilities.

The main application dependencies are Express,
express-session, bcrypt and pg.

This result does not guarantee that the application
has no security problems.

### Session cookies and CSRF

The session cookie was inspected using Chrome DevTools.

| Cookie property | Observed value |
| --- | --- |
| HttpOnly | Enabled |
| SameSite | Lax |
| Secure | Disabled in local development |
| Expiration | Session |

The Dockerfile sets NODE_ENV=production, which enables
the Secure flag in the production configuration.

SameSite=Lax provides some protection against cross-site
requests. A complete CSRF test was not performed.

The session cookie value is not included in this report.

### HTTP error handling

The following requests were sent to the local application:

- GET /no-such-page
- POST /api/bookings with malformed JSON

Results:

| Request | Status | Response |
| --- | --- | --- |
| Unknown page | 404 | Not found |
| Malformed JSON | 400 | The request body is not valid JSON. |

No stack trace or database error was returned in the
tested HTTP response bodies.

### Secrets review

Commands used:

- git log -p -S "password" --oneline
- git log -p -S "API_KEY" --oneline

No real credentials were identified in the inspected
history excerpts.

This was not a comprehensive secret-scanning audit.

## Confirmed issues no agent found

None confirmed beyond the original agent findings.

The follow-up review identified R5 as a possible
MCP boundary problem, but its security impact
was not independently reproduced.

## Replies to the review of my project

Waiting for my peer's review of my project.
