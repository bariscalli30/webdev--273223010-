import test from 'node:test';
import assert from 'node:assert';
import { createApp } from '../src/app.js';

test('AC-16: GET /health returns 200 {"status":"ok","db":"ok"} when healthy', async () => {
  const mockDb = {
    async healthCheck() { return true; }
  };
  const app = createApp(mockDb);
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/health`);
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(data, { status: 'ok', db: 'ok' });
  } finally {
    server.close();
  }
});

test('AC-16: GET /health returns 503 {"status":"error","db":"down"} when the database fails', async () => {
  const mockDb = {
    async healthCheck() { throw new Error('DB connection failed'); }
  };
  const app = createApp(mockDb);
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/health`);
    const data = await res.json();
    assert.strictEqual(res.status, 503);
    assert.deepStrictEqual(data, { status: 'error', db: 'down' });
  } finally {
    server.close();
  }
});

test('AC-17: Requesting an unknown path returns 404 and one short message', async () => {
  const app = createApp({});
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/nonexistent-path-12345`);
    const text = await res.text();
    assert.strictEqual(res.status, 404);
    assert.ok(text.includes('not found') || text.includes('error'), 'Should contain a short message');
    assert.ok(!text.includes('at '), 'No stack trace in response');
  } finally {
    server.close();
  }
});

test('AC-18: Unreadable requests return 400 status', async () => {
  const app = createApp({});
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ broken json'
    });
    const text = await res.text();
    assert.strictEqual(res.status, 400);
    assert.ok(!text.includes('at '), 'No stack trace in response');
  } finally {
    server.close();
  }
});

test('AC-18: Server errors return 500 status and no stack trace ever reaches the response', async () => {
  const mockDb = {
    async getEventById() { throw new Error('Database crash with secret info /var/www/secret'); }
  };
  const app = createApp(mockDb, { id: 1, email: 'user@example.com' });
  const server = app.listen(0);
  const port = server.address().port;

  try {
    const res = await fetch(`http://localhost:${port}/events/1/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const text = await res.text();
    assert.strictEqual(res.status, 500);
    assert.ok(!text.includes('secret'), 'No internal details or stack trace in response');
    assert.ok(!text.includes('at '), 'No stack trace in response');
  } finally {
    server.close();
  }
});
