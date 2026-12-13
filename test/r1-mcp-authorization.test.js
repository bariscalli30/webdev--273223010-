import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventService } from '../src/services/eventService.js';

function callMcp(user) {
  const params = {
    name: 'get_event_attendees',
    arguments: { eventId: 1 }
  };

  if (user !== undefined) {
    params.user = user;
  }

  const request = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params
  };

  const result = spawnSync(
    process.execPath,
    ['mcp-server/server.js'],
    {
      input: JSON.stringify(request) + '\n',
      encoding: 'utf8',
      timeout: 5000,
      env: {}
    }
  );

  assert.ifError(result.error);
  assert.equal(result.status, 0);

  return JSON.parse(result.stdout.trim());
}

test('R1: MCP rejects unauthenticated attendee requests', () => {
  const response = callMcp();

  assert.equal(response.result?.isError, true);
});

test('R1: MCP rejects unverified organizer identity', () => {
  const response = callMcp({
    id: 1,
    role: 'organizer'
  });

  assert.equal(response.result?.isError, true);
});

test('R1: EventService rejects non-organizer users', async () => {
  const service = new EventService({
    async getEventById(id) {
      return { id, title: 'Test Event' };
    },
    async getEventAttendees() {
      return [{ id: 1, name: 'Test Attendee' }];
    }
  });

  await assert.rejects(
    () => service.getEventAttendees(1, {
      id: 2,
      role: 'student'
    }),
    error => error.status === 403
  );
});
