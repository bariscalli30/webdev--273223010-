
# Readiness report: Club Events

Date: 11 December 2026

## 1. Live URL and how to verify it

Live application:
https://webdev-273223010.onrender.com

The application runs on Render using Docker and Node.js.
The database is hosted on Neon PostgreSQL.

The application can be checked by:

- Opening /health and checking the database status.
- Creating an account or signing in with GitHub.
- Browsing the events page.
- Generating an event description using AI Event Draft.

Health response:

`{"status":"ok","db":"ok"}`

The latest tested application commit is `47cdec1`.

Test results:

| Measurement | Result |
| --- | --- |
| Automated tests | 104 passed, 0 failed |
| Service line coverage | 100% |
| Service branch coverage | 100% |
| Service function coverage | 100% |
| Overall line coverage | 80.47% |
| GitHub Actions CI | Passed in 28 seconds |
| Automatic deployment | 24.2 seconds |

How I checked: Evidence includes the npm coverage output,
GitHub Actions CI #10, the Render deployment dashboard,
and a successful curl request to /health.

Some acceptance tests are still placeholders, so the
passing test count does not prove that every feature
in SPEC.md is implemented.

![CI result](docs/ui/gemini-ci-success.webp)

![Render deployment](docs/ui/gemini-render-success.webp)


## 2. Environment variables

| Name | Purpose | Source | Secret |
| --- | --- | --- | --- |
| DATABASE_URL | PostgreSQL connection | Neon dashboard | Yes |
| SESSION_SECRET | Signs the session cookie | Randomly generated value | Yes |
| PORT | Application port | Render or local default | No |
| NODE_ENV | Runtime environment | Render configuration | No |
| GITHUB_CLIENT_ID | GitHub OAuth application ID | GitHub Developer Settings | No |
| GITHUB_CLIENT_SECRET | GitHub OAuth authentication | GitHub Developer Settings | Yes |
| GITHUB_CALLBACK_URL | OAuth callback address | Application HTTPS URL | No |
| GEMINI_API_KEY | Access to the Gemini API | Google AI Studio | Yes |

DATABASE_URL and SESSION_SECRET are required.
The application checks the required variables at startup.

GitHub OAuth is enabled when its configuration is available.
The model feature uses fallback text when GEMINI_API_KEY
is missing or the provider cannot return a valid result.

Real secret values are stored outside the repository.
The .env.example file contains only example values.

PUBLIC_BASE_URL is still present in Render but is not
used by the current application code.

How I checked: The environment variable references were
reviewed using grep in src and mcp-server. The Render
environment settings and .env.example were also inspected.
git ls-files -- .env returned no tracked file.

![Environment configuration](docs/ui/render-environment-final.webp)


## 3. What happens when things fail

### HTTP errors

| Test | Expected status | Actual status |
| --- | --- | --- |
| Healthy application | 200 | 200 |
| Unknown page | 404 | 404 |
| Invalid JSON | 400 | 400 |
| Unauthorized AI request | 401 | 401 |
| Database unavailable | 503 | 503 |

The application returns short error messages instead
of exposing internal stack traces.

How I checked: curl requests were sent to the deployed
application. A separate local Docker container was started
with an invalid database connection for the failure test.

The database failure response was:

`{"status":"error","db":"down"}`

The events endpoint also returned a generic internal
server error when the database was unavailable.

![Database failure](docs/ui/database-error-ui.webp)

### Database persistence

A test account named Lab4 Persistence Test was created.
Its database ID was 2.

The application was manually redeployed in 64 seconds.
After the deployment, the same database record was still
available with the same ID and creation date. Signing
in with the test account also worked.

How I checked: The record was inspected in Neon before
and after deployment. The same account was used to sign
in after the new container started.

![Persistence result](docs/ui/persistence-after.webp)

![Persistence redeployment](docs/ui/persistence-redeploy.webp)

### Rollback

The application was rolled back from commit `47cdec1`
to the previous commit `a4c5fc7`.

| Measurement | Result |
| --- | --- |
| Render rollback duration | 11.4 seconds |
| Manual stopwatch measurement | 15.95 seconds |
| Restoration of latest version | 23.5 seconds |

The latest version was restored after the rollback.
Auto-Deploy was set back to After CI Checks Pass.

How I checked: The rollback and restoration were performed
in the Render dashboard. Both deployments showed Live.
After restoring the latest version, /health returned
status ok and database ok.

![Rollback](docs/ui/rollback-success.webp)

![Restored deployment](docs/ui/rollback-restored.webp)

![Auto-deploy setting](docs/ui/auto-deploy-restored.webp)


## 4. Four states of one screen

The selected screen is AI Event Draft.

### Empty

The initial form is displayed without a generated result.
The user can enter the event title, club name and notes.

![Empty state](docs/ui/ui-empty.webp)

### Loading

The Generate description button is disabled while
the request is being processed.

The page shows Generating suggestion...

![Loading state](docs/ui/ui-loading.png)

### Error

Invalid input displays a readable validation message:

Enter valid event details and confirm consent.

![Error state](docs/ui/ui-error.png)

### Success

The application displays a generated description and tags.
The result is labelled as an AI suggestion.

![Success state](docs/ui/gemini-production-success.webp)

How I checked: The empty form was opened, network throttling
was used to observe the loading state, invalid event details
were submitted, and a valid request was sent to Gemini.

The draft screen was also checked at 380, 768 and
1280 pixels using Chrome DevTools.

![380 px](docs/ui/responsive-380.webp)

![768 px](docs/ui/responsive-768.webp)

![1280 px](docs/ui/responsive-1280.webp)

Other screens still need a complete four-state and
responsive layout review.


## 5. Request waterfall

The Events page was inspected using Chrome DevTools.

| Measurement | Result |
| --- | --- |
| HTTP status | 200 |
| Events document request | 83 ms |
| Document transfer size | 1.9 kB |
| Visible network entries | 3 |
| Browser cache | Disabled |
| Network throttling | None |

An earlier measurement showed 86 ms for the document
request.

Two visible network entries were injected browser scripts.
They are not confirmed application resources.

The Events page uses server-side rendering. The server
fetches event data before returning the HTML document.

The complete dependency chain, Finish time and
DOMContentLoaded time were not recorded. The 83 ms
measurement is the document request time, not the
total page loading time.

The final exercise checker also observed a cold-start
response taking approximately 14 seconds.

How I checked: The Events page was reloaded with the
Network panel open, Disable cache enabled and No throttling
selected.

![Network waterfall](docs/ui/request-waterfall-partial.webp)


## 6. Security basics checked

### Secrets and HTTPS

The production application uses HTTPS.

The .env file is ignored by Git and is not tracked.
The local environment file was moved outside the repository.

Only placeholder values are included in .env.example.

How I checked: git ls-files -- .env and
git check-ignore -v .env were used. The live HTTPS
address and Render environment settings were inspected.

A complete final review of all tracked files and Git
history for exposed credentials is not documented.

### Authentication

Local account passwords are stored as scrypt hashes.
Plaintext passwords are not stored in the database.

GitHub OAuth uses state and PKCE protection.

Account linking requires verification of the existing
local account before attaching a matching GitHub identity.

How I checked: Authentication tests passed. Local and GitHub
sign-in were tested on the live application. The local
account password hash was inspected in Neon. Account
linking and OAuth state handling were checked by
automated tests.

### Session cookies

| Setting | Purpose |
| --- | --- |
| HttpOnly | Prevents normal client-side JavaScript from reading the session cookie |
| Secure | Restricts cookie transmission to HTTPS in production |
| SameSite=Lax | Reduces cross-site request risks |

Session information is stored in PostgreSQL.
The session ID is regenerated after successful authentication.

How I checked: These settings are implemented in
src/security/session.js and the authentication routes.
Session and authentication tests passed. A separate
browser inspection of every production cookie flag
was not recorded.

### Authorization and CSRF

Protected routes require an authenticated user.
State-changing authenticated requests use CSRF protection.

The AI Event Draft feature requires explicit consent
before sending event details to Gemini.

How I checked: The isolated HTTP test rejected anonymous
access, missing CSRF tokens and missing consent.
The live unauthorized AI request returned HTTP 401.

Cross-account ownership checks were not fully tested.
A second-account delete test could not be completed
because the relevant delete functionality is not implemented.


## 7. Known gaps, ranked by risk

### 1. High risk - MCP authorization

The MCP server accepts user information from the caller
and has a default organizer identity. It does not verify
a real authenticated user or access token.

The MCP server is currently a local prototype using
mock data.

Next step: Implement trusted authentication and enforce
permissions before connecting MCP to production data.

How I checked: Reviewed mcp-server/server.js.

### 2. High risk - Concurrent event registration

The service checks capacity before inserting a registration.
Concurrent requests may pass the capacity check at the
same time.

Next step: Make capacity checking and registration atomic
using a database transaction and appropriate locking.

How I checked: Reviewed the event registration flow.
A concurrent capacity test was not performed.

### 3. High risk - Incomplete security verification

The final Git history secrets review and cross-account
ownership tests are not fully documented.

A complete session and authorization security review
is still needed.

Next step: Complete the secrets audit, verify credential
rotation where needed, inspect cookie flags and add
cross-account authorization tests.

How I checked: Reviewed the available security tests
and identified missing evidence.

### 4. Medium risk - Missing event management features

The following planned features are incomplete:

- Waitlist management.
- Registration cancellation.
- Organizer event creation and editing.
- Event cancellation.
- Registered events screen.
- Upcoming-only event filtering.
- Personalized AI recommendations.

Next step: Complete these features with validation,
authorization and automated tests.

How I checked: Compared SPEC.md with the current
implementation and available screens.

### 5. Medium risk - Acceptance test quality

Some acceptance tests contain placeholder assertions.
The 104 passing tests therefore do not demonstrate
all planned acceptance criteria.

Next step: Replace placeholders with real functional
tests and add the AI draft HTTP checks to the
automated test suite.

How I checked: Reviewed the acceptance test structure
and coverage results.

### 6. Medium risk - Incomplete UI and accessibility checks

The following 13 items remain unchecked in docs/UI.md:

| Item | Remaining work |
| --- | --- |
| Spacing and typography | Verify shared design tokens across screens |
| Responsive layout | Test all screens at 380, 768 and 1280 px |
| Layout stability | Measure layout shifts |
| Loading | Verify all screens and loading indicator timing |
| Empty | Verify empty states across screens |
| Error | Improve and test error states across screens |
| Success | Verify feedback for every main action |
| Keyboard navigation | Test the complete flow without a mouse |
| Visible focus | Test focus indicators across all screens |
| Text contrast | Measure contrast using an accessibility tool |
| Input labels | Complete accessibility and screen reader checks |
| Page title and language | Inspect every page |
| Touch targets | Measure interactive controls across all screens |

Next step: Complete these checks and update the
UI checklist with real evidence.

How I checked: Reviewed docs/UI.md and the available
UI screenshots. The AI Event Draft screen was tested,
but the complete application was not.

### 7. Medium risk - AI privacy and reliability

The model accepts free-text event details.
Users could enter personal information even though
the form warns them not to do so.

The generated result is checked for its structure and
length, but factual accuracy is not guaranteed.

Next step: Improve privacy controls, output validation
and model monitoring.

How I checked: Reviewed the model request, validation
logic and consent form.

### 8. Low risk - Hosting performance

The free Render service may sleep when inactive.
The full request waterfall was not measured.

The database library also displays a warning about
future changes to SSL connection mode behaviour.

Next step: Record complete performance measurements
and explicitly review the database SSL configuration
before upgrading the database library.

How I checked: Observed the cold-start delay, the
Network panel measurements and Render deployment logs.


## 8. Model feature

- **Data that leaves the app:** Event title, club name and organizer notes are sent to Google Gemini after user consent. Passwords, session cookies and database credentials are not included in the prompt.
- **Cost per request:** Estimated $0.00065 for 500 input and 200 output tokens using standard paid pricing. Google pricing checked on 2026-12-11. Actual token usage was not measured.
- **Provider down:** The application uses deterministic fallback text after a timeout, rate limit or invalid response.
- **Pricing source:** https://ai.google.dev/gemini-api/docs/pricing


### Model

Gemini 3.5 Flash-Lite

Model ID: gemini-3.5-flash-lite

The model generates an event description and suggested
tags from information provided by the user.

### Data sent to the provider

The following information leaves the application
and is sent to Google Gemini:

- Event title.
- Club name.
- Organizer notes.
- Instructions for generating a description and tags.

Account passwords, session cookies, database credentials
and GitHub access tokens are not included in the model
prompt.

The API key is used for authentication with the provider.

Users must confirm consent before the request.
The form warns users not to enter private information.

However, personal information entered manually into
the free-text fields is not automatically removed.

Google's pricing page states that free-tier content
may be used to improve its products.

### Estimated cost

Pricing checked on 11 December 2026.

| Token type | Paid standard API price per 1 million tokens |
| --- | --- |
| Input tokens | $0.30 |
| Output tokens, including thinking | $2.50 |

Example request:

- Estimated input tokens: 500.
- Estimated output tokens: 200.
- Input cost: $0.00015.
- Output cost: $0.00050.
- Total estimated cost: $0.00065 per request.

The free tier has no token charge within its available
limits.

This calculation is an estimate based on assumed token
counts. Actual token usage was not measured.

Pricing source:
https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite

### Failure handling

The model request has an 8-second timeout.

If the API key is missing, the provider is down,
a rate limit occurs, or the response is invalid,
the service returns a deterministic fallback.

The user sees:

AI unavailable - template used.

Generated suggestions are not automatically published.

How I checked: Seven model service tests passed.
A real Gemini API request was tested in the terminal.
The deployed application displayed both a successful
AI result and a fallback result.

A missing-key fallback was also tested with an isolated
local HTTP server. The production API key was not
deliberately disabled, and the exact cause of the
observed production fallback was not identified.

![Model success](docs/ui/gemini-production-success.webp)

![Model fallback](docs/ui/gemini-production-fallback.webp)


## 9. MCP

The MCP server runs locally through standard input
and standard output.

Start command:

`npm run mcp`

The current tools are:

| Tool | Purpose |
| --- | --- |
| find_lecture | Search lecture information |
| list_recent_messages | Return a recent messages response |
| find_event | Search club events |
| get_event_attendees | Return sample event attendees |
| recommend_events | Return sample event recommendations |

The MCP server uses EventService for event-related tools,
but currently uses mock data instead of Neon PostgreSQL.

The server does not validate an authentication token.
A caller can supply user information, and a default
organizer identity is used when user information is missing.

Therefore, the server must not be treated as a secure
production service.

It is not deployed as a public MCP endpoint. Keeping
it local and using mock data avoids exposing real event
and attendee information through these unfinished
authorization rules.

The MCP tool names and functionality also differ from
the original SPEC.md.

How I checked: Reviewed mcp-server/server.js and ran:

`node mcp-server/check.mjs -- npm run --silent mcp`

Result: 12/12 checks passed.

These checks verify basic MCP protocol behaviour,
tool descriptions and error handling. They do not
prove production security or database integration.

The next step is to implement trusted user authentication
and permissions before exposing real production data.
