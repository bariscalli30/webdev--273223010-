import test from 'node:test';
import assert from 'node:assert/strict';
import { EventService } from '../src/services/eventService.js';
import { PosterService } from '../src/services/posterService.js';

test('EventService registers a user successfully', async () => {
  const db = {
    getEventById: async () => ({ id: 1, title: 'Workshop', capacity: 5 }),
    isUserRegistered: async () => false,
    getRegistrationCount: async () => 2,
    createRegistration: async () => ({ id: 10, userId: 7, eventId: 1 })
  };

  const result = await new EventService(db).registerForEvent(7, 1);

  assert.equal(result.success, true);
  assert.equal(result.registration.id, 10);
  assert.equal(result.event.title, 'Workshop');
});

test('EventService rejects registration when event does not exist', async () => {
  const service = new EventService({
    getEventById: async () => null
  });

  await assert.rejects(
    service.registerForEvent(7, 999),
    error => error.status === 404 && error.message === 'Event not found'
  );
});

test('EventService rejects an existing registration', async () => {
  const service = new EventService({
    getEventById: async () => ({ id: 1, title: 'Workshop', capacity: 5 }),
    isUserRegistered: async () => true
  });

  await assert.rejects(
    service.registerForEvent(7, 1),
    error => error.status === 409 && error.message.includes('Workshop')
  );
});

test('EventService rejects registration when event is full', async () => {
  const service = new EventService({
    getEventById: async () => ({ id: 1, title: 'Workshop', capacity: 2 }),
    isUserRegistered: async () => false,
    getRegistrationCount: async () => 2
  });

  await assert.rejects(
    service.registerForEvent(7, 1),
    error => error.status === 409 && error.message === 'This event is full'
  );
});

test('EventService converts database duplicate error to 409', async () => {
  const service = new EventService({
    getEventById: async () => ({ id: 1, title: 'Workshop', capacity: 5 }),
    isUserRegistered: async () => false,
    getRegistrationCount: async () => 0,
    createRegistration: async () => {
      const error = new Error('Unique constraint violation');
      error.code = '23505';
      throw error;
    }
  });

  await assert.rejects(
    service.registerForEvent(7, 1),
    error => error.status === 409 && error.message.includes('Workshop')
  );
});

test('EventService propagates other database errors', async () => {
  const databaseError = new Error('Database unavailable');

  const service = new EventService({
    getEventById: async () => ({ id: 1, title: 'Workshop', capacity: 5 }),
    isUserRegistered: async () => false,
    getRegistrationCount: async () => 0,
    createRegistration: async () => {
      throw databaseError;
    }
  });

  await assert.rejects(
    service.registerForEvent(7, 1),
    error => error === databaseError
  );
});

test('EventService findEvents uses the database method', async () => {
  const expected = [{ id: 1, title: 'Workshop' }];
  const service = new EventService({
    findEvents: async query => {
      assert.equal(query, 'music');
      return expected;
    }
  });

  assert.deepEqual(await service.findEvents('music'), expected);
});

test('EventService findEvents returns an empty array without a database method', async () => {
  assert.deepEqual(await new EventService({}).findEvents('music'), []);
});

test('EventService getEventAttendees rejects an unauthenticated user', async () => {
  const service = new EventService({});

  await assert.rejects(
    service.getEventAttendees(1, null),
    error => error.status === 401
  );
});

test('EventService getEventAttendees rejects a missing event', async () => {
  const service = new EventService({
    getEventById: async () => null
  });

  await assert.rejects(
    service.getEventAttendees(999, { id: 7, role: 'organizer' }),
    error => error.status === 404
  );
});

test('EventService getEventAttendees returns attendees', async () => {
  const expected = [{ id: 7, name: 'Member' }];
  const service = new EventService({
    getEventById: async () => ({ id: 1, title: 'Workshop' }),
    getEventAttendees: async () => expected
  });

  assert.deepEqual(
    await service.getEventAttendees(1, { id: 7, role: 'organizer' }),
    expected
  );
});

test('EventService getEventAttendees returns an empty array without a database method', async () => {
  const service = new EventService({
    getEventById: async () => ({ id: 1, title: 'Workshop' })
  });

  assert.deepEqual(
    await service.getEventAttendees(1, { id: 7, role: 'organizer' }),
    []
  );
});

test('EventService recommendEvents rejects a missing user ID', async () => {
  const service = new EventService({});

  await assert.rejects(
    service.recommendEvents(null),
    error => error.status === 401
  );
});

test('EventService recommendEvents returns recommendations', async () => {
  const expected = [{ id: 2, title: 'Music Night' }];
  const service = new EventService({
    recommendEvents: async userId => {
      assert.equal(userId, 7);
      return expected;
    }
  });

  assert.deepEqual(await service.recommendEvents(7), expected);
});

test('EventService recommendEvents returns an empty array without a database method', async () => {
  assert.deepEqual(await new EventService({}).recommendEvents(7), []);
});

test('PosterService returns fallback when no API key is configured', async () => {
  const service = new PosterService(async () => {
    throw new Error('The client should not be called');
  }, '');

  const result = await service.processPoster(Buffer.from('image'));

  assert.equal(result.title, 'Untitled Event');
  assert.equal(result.location, 'To be announced');
  assert.ok(result.date);
});

test('PosterService returns fallback when the API responds with an error', async () => {
  const service = new PosterService(
    async () => ({ ok: false, status: 429 }),
    'test-key'
  );

  const result = await service.processPoster(Buffer.from('image'));
  assert.equal(result.title, 'Untitled Event');
});

test('PosterService returns fallback when model output has no title', async () => {
  const service = new PosterService(
    async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'No title was found' }] } }]
      })
    }),
    'test-key'
  );

  const result = await service.processPoster(Buffer.from('image'));
  assert.equal(result.title, 'Untitled Event');
});

test('PosterService returns fallback when model response has no candidates', async () => {
  const service = new PosterService(
    async () => ({
      ok: true,
      json: async () => ({ candidates: [] })
    }),
    'test-key'
  );

  const result = await service.processPoster(Buffer.from('image'));
  assert.equal(result.title, 'Untitled Event');
});

test('PosterService returns fallback when model response is null', async () => {
  const service = new PosterService(
    async () => ({
      ok: true,
      json: async () => null
    }),
    'test-key'
  );

  const result = await service.processPoster(Buffer.from('image'));
  assert.equal(result.title, 'Untitled Event');
});

test('PosterService returns fallback when response JSON parsing fails', async () => {
  const service = new PosterService(
    async () => ({
      ok: true,
      json: async () => {
        throw new Error('Invalid JSON');
      }
    }),
    'test-key'
  );

  const result = await service.processPoster(Buffer.from('image'));
  assert.equal(result.title, 'Untitled Event');
});