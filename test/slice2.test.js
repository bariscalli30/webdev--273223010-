import test from 'node:test';
import assert from 'node:assert';
import express from 'express';
import { createEventRouter } from '../src/routes/events.js';
import { EventService } from '../src/services/eventService.js';

function createApp(db, user = null) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    if (user) {
      req.user = user;
    }
    next();
  });
  app.use('/events', createEventRouter(new EventService(db)));
  return app;
}

test('AC-12: A signed-in member can register for an upcoming event that has free places, and a new row appears in the registrations table', async () => {
  const registrationsTable = [];
  const mockDb = {
    async getEventById(eventId) {
      if (eventId === 1) {
        return { id: 1, title: 'Music Festival', capacity: 10 };
      }
      return null;
    },
    async isUserRegistered(userId, eventId) {
      return registrationsTable.some(r => r.userId === userId && r.eventId === eventId);
    },
    async getRegistrationCount(eventId) {
      return registrationsTable.filter(r => r.eventId === eventId).length;
    },
    async createRegistration(userId, eventId) {
      const reg = { id: registrationsTable.length + 1, userId, eventId };
      registrationsTable.push(reg);
      return reg;
    }
  };

  const app = createApp(mockDb, { id: 42, email: 'member@example.com' });
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(registrationsTable.length, 1);
    assert.strictEqual(registrationsTable[0].userId, 42);
    assert.strictEqual(registrationsTable[0].eventId, 1);
  } finally {
    server.close();
  }
});

test('AC-13: A second registration attempt for the same event by the same member is refused with 409 and a message naming the event', async () => {
  const registrationsTable = [{ id: 1, userId: 42, eventId: 1 }];
  const mockDb = {
    async getEventById(eventId) {
      if (eventId === 1) {
        return { id: 1, title: 'Python Workshop', capacity: 10 };
      }
      return null;
    },
    async isUserRegistered(userId, eventId) {
      return registrationsTable.some(r => r.userId === userId && r.eventId === eventId);
    },
    async getRegistrationCount(eventId) {
      return registrationsTable.filter(r => r.eventId === eventId).length;
    },
    async createRegistration(userId, eventId) {
      const reg = { id: registrationsTable.length + 1, userId, eventId };
      registrationsTable.push(reg);
      return reg;
    }
  };

  const app = createApp(mockDb, { id: 42, email: 'member@example.com' });
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();

    assert.strictEqual(res.status, 409);
    assert.ok(data.error.includes('Python Workshop'), `Error message should name the event, got: ${data.error}`);
  } finally {
    server.close();
  }
});

test('AC-14: Attempting to register for an event with no free places is refused with 409 and a message stating that the event is full', async () => {
  const registrationsTable = [
    { id: 1, userId: 101, eventId: 1 },
    { id: 2, userId: 102, eventId: 1 }
  ];
  const mockDb = {
    async getEventById(eventId) {
      if (eventId === 1) {
        return { id: 1, title: 'Full Concert', capacity: 2 };
      }
      return null;
    },
    async isUserRegistered(userId, eventId) {
      return registrationsTable.some(r => r.userId === userId && r.eventId === eventId);
    },
    async getRegistrationCount(eventId) {
      return registrationsTable.filter(r => r.eventId === eventId).length;
    },
    async createRegistration(userId, eventId) {
      const reg = { id: registrationsTable.length + 1, userId, eventId };
      registrationsTable.push(reg);
      return reg;
    }
  };

  const app = createApp(mockDb, { id: 42, email: 'member@example.com' });
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();

    assert.strictEqual(res.status, 409);
    assert.strictEqual(data.error, 'This event is full');
  } finally {
    server.close();
  }
});

test('AC-15: A visitor who is not signed in cannot register and gets redirected or receives 401', async () => {
  const mockDb = {
    async getEventById(eventId) {
      return { id: 1, title: 'Test Event', capacity: 10 };
    },
    async isUserRegistered() { return false; },
    async getRegistrationCount() { return 0; },
    async createRegistration() {}
  };

  const app = createApp(mockDb, null);
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const resJson = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'manual'
    });
    assert.strictEqual(resJson.status, 401);

    const resHtml = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Accept': 'text/html', 'Content-Type': 'application/json' },
      redirect: 'manual'
    });
    assert.ok(resHtml.status === 302 || resHtml.status === 301 || resHtml.status === 307 || resHtml.status === 308);
  } finally {
    server.close();
  }
});
