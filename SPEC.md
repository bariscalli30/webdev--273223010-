# Club Events

## Project option
Club events

## Goals
- Allow students to browse campus club events, RSVP, manage registrations, and join waitlists when capacity is reached.
- Allow club organizers to create, edit, and cancel events, manage capacity limits, and view attendee lists.

## Non-goals
- Processing real-money ticket payments or refunds inside the app.
- Native iOS or Android mobile applications outside the web interface.
- Building a full campus-wide messaging or chat system.

## Constraints
- Backend runs on Node.js (22, Alpine) with PostgreSQL (Neon) and `DATABASE_URL` over SSL.
- Generative AI features use `gemini-3.5-flash-lite` via `GEMINI_API_KEY` and must degrade gracefully when unavailable.
- All 30 structural checks in `npm test` (`checks/ex2.mjs`) and test suites must pass without committing secrets.

## Acceptance criteria
- AC-1: A student can view a list of upcoming club events with title, date, location, and remaining capacity.
- AC-2: An authenticated student can RSVP to an open event and see the event in their registered events list.
- AC-3: When an event reaches full capacity, a student can join the waitlist and see their waitlisted status.
- AC-4: A student can cancel their registration or waitlist spot, freeing capacity for the next person.
- AC-5: A club organizer can create a new event tied to a club they manage with valid date and capacity fields.
- AC-6: A club organizer can update event details or cancel an event, updating visibility and attendee status.
- AC-7: Users can sign in with email and a hashed password, or via a configured social provider.
- AC-8: If a user signs in with a social provider using an email matching an existing account, accounts are linked safely without duplicating user records.

## The model feature
- Model: `gemini-3.5-flash-lite`
- Input: Event title, club context, short organizer notes for description/tag drafting, or a student's registered and past events for recommendations and summaries.
- Output: Concise event description and tags, or short personalized event suggestions and summaries.
- Failure plan: If the provider is slow, times out, hits rate limits (429), or returns wrong/invalid output, the app falls back to deterministic template text or standard event listings and shows a non-blocking notice so the user is not disrupted.

## MCP tools
| Tool | Description |
| --- | --- |
| `list_events` | Lists upcoming club events with optional filtering by club or date. |
| `get_event_details` | Returns full details and current registration/waitlist counts for a specific event. |
| `rsvp_event` | Registers an authenticated user for an event or places them on the waitlist when full. |

## Auth
- Local sign-in: Users register and sign in with email and password, where the password is stored only as a hashed value (never plaintext).
- Social provider: Users can sign in via GitHub OAuth as a social provider.
- Account linking: When a user signs in with both local sign-in and GitHub using a verified matching email, link the GitHub identity to the existing user account rather than creating a duplicate account.

## UI
- **Stack:** Server-rendered HTML/templates or lightweight web UI served by the Node.js application, following `docs/UI.md`.
- **Screens:** Events feed/list screen, event detail & RSVP screen, organizer event creation/management screen, and sign-in/account screen.

## Architecture
| Screen | Rendered | Why | While loading |
| --- | --- | --- | --- |
| Events | Server-side | To show current events from the database. | The browser waits for the page to load. |
| Sign in | Server-side | To keep authentication simple and secure. | The browser waits for the server response. |
| Register | Server-side | To validate and create user accounts on the server. | The browser waits for the registration result. |
| My account | Server-side | To display the current user's account information. | The browser waits for the account page. |
| Account linking | Server-side | To verify and link existing user accounts securely. | The browser waits for verification. |
| AI Event Draft | Server-side + client-side JavaScript | To generate event descriptions and tags using Gemini. | Shows "Generating suggestion..." and disables the button. |

## Spec vs result

### Implemented
- Events listing with title, date, location and remaining capacity.
- RSVP backend with duplicate registration and capacity checks.
- Local registration and login with hashed passwords.
- GitHub OAuth and secure account linking.
- Gemini event description and tag generation.
- Fallback when the AI service is unavailable.
- Docker, Neon PostgreSQL, Render deployment and CI.

### Simplified or missing
- The events list does not have a dedicated upcoming-only filter.
- A separate registered events screen is not implemented.
- Waitlist and registration cancellation are not implemented.
- Organizer event creation, editing and cancellation are missing.
- Personalized AI recommendations are not implemented.
- MCP tools differ from the original specification.
- Some acceptance tests are placeholders and need real assertions.
- Some UI and accessibility checks remain incomplete.