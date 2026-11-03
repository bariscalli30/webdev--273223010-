# Architecture Flow Trace

## Request Trace: Register for an Event (`POST /events/:id/register`)

This document traces a single user request through every layer of the Club Events application.

### 1. HTTP Request Arrival & Routing Layer
- **File:** `src/routes/events.js`
- **Description:** An incoming HTTP `POST` request to `/events/:id/register` arrives at the Express application router.
- **Action:** The router extracts `eventId` from request parameters and `userId` from `req.user`.

### 2. Authentication Middleware Layer
- **File:** `src/middleware/auth.js`
- **Description:** The `requireAuth` middleware executes prior to the route handler.
- **Action:** It verifies that `req.user` or session user exists. If unauthenticated, it returns `401 Unauthorized` (for API calls) or redirects to `/login` (for HTML requests).

### 3. Business Logic Service Layer
- **File:** `src/services/eventService.js`
- **Description:** The route handler calls `eventService.registerForEvent(userId, eventId)`.
- **Action:** 
  - Validates that the event exists (`getEventById`).
  - Checks for duplicate registration (`isUserRegistered`).
  - Verifies event capacity (`getRegistrationCount` vs `capacity`).
  - Throws status `404` or `409` errors if validation fails.
  - Calls data access layer to create the registration.

### 4. Data Access & Database Layer
- **File:** `migrations/001-create-events-and-registrations.sql` & data access adapter
- **Description:** Only the data access layer interacts with PostgreSQL (`users`, `events`, `registrations` tables).
- **Action:** Inserts a new row into `registrations` table and commits transaction.

---

## Alternative Entry Point: MCP Server
- **File:** `mcp-server/server.js`
- **Description:** MCP tool calls (e.g., `find_event`, `get_event_attendees`, `recommend_events`) execute via JSON-RPC protocol.
- **Action:** MCP tools bypass the HTTP layer entirely and call `EventService` functions directly, enforcing identical business logic and authorization rules.
