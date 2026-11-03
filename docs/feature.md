# Feature Architecture & Request Trace

## Request Trace: Register for an Event (`POST /events/:id/register`)

1. **HTTP Route Handler (`src/routes/events.js`)**: Receives the POST request, extracts parameters, and calls `eventService.registerForEvent`.
2. **Authentication Middleware (`src/middleware/auth.js`)**: Verifies user session/authentication.
3. **Service Layer (`src/services/eventService.js`)**: Enforces business rules (event existence, duplicate registration checks, capacity limits).
4. **Data Access / Database Layer (`migrations/001-create-events-and-registrations.sql`)**: Executes SQL insert into `registrations`.
