
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';

const sampleEvents = [
  {
    id: 1,
    title: 'Welcome Meetup',
    description: 'Kickoff gathering for new club members.',
    date: '2026-12-03T17:45:00.000Z',
    location: 'Main Hall',
    capacity: 50,
    remaining_places: 50
  },
  {
    id: 2,
    title: 'Web Dev Workshop',
    description: 'Hands-on web development session.',
    date: '2026-12-10T17:45:00.000Z',
    location: 'Lab 204',
    capacity: 30,
    remaining_places: 0
  }
];

async function startServer(t, fakeDb) {
  const app = createApp(fakeDb);
  const server = app.listen(0, '127.0.0.1');

  await once(server, 'listening');

  t.after(() => new Promise((resolve) => {
    server.close(resolve);
  }));

  return `http://127.0.0.1:${server.address().port}`;
}

test('Events page renders event details and remaining capacity', async (t) => {
  const fakeDb = {
    async findEvents() {
      return sampleEvents;
    }
  };

  const url = await startServer(t, fakeDb);

  const response = await fetch(`${url}/events`, {
    headers: { Accept: 'text/html' }
  });

  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Club Events/);
  assert.match(html, /Welcome Meetup/);
  assert.match(html, /Web Dev Workshop/);
  assert.match(html, /Main Hall/);
  assert.match(html, /50 places available/);
  assert.match(html, /Fully booked/);
  assert.match(html, /lang="en"/);
});

test('Events API returns JSON data', async (t) => {
  const fakeDb = {
    async findEvents() {
      return sampleEvents;
    }
  };

  const url = await startServer(t, fakeDb);

  const response = await fetch(`${url}/events`, {
    headers: { Accept: 'application/json' }
  });

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.length, 3);
  assert.equal(data[0].title, 'Welcome Meetup');
  assert.equal(data[0].remaining_places, 50);
  assert.equal(data[1].remaining_places, 0);
});

test('Events search returns matching events', async (t) => {
  const fakeDb = {
    async findEvents(query) {
      assert.equal(query, 'Workshop');

      return sampleEvents.filter((event) =>
        event.title.toLowerCase().includes(
          query.toLowerCase()
        )
      );
    }
  };

  const url = await startServer(t, fakeDb);

  const response = await fetch(
    `${url}/events?q=Workshop`,
    {
      headers: { Accept: 'text/html' }
    }
  );

  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Web Dev Workshop/);
  assert.doesNotMatch(html, /Welcome Meetup/);
});

test('Events page displays an empty state', async (t) => {
  const fakeDb = {
    async findEvents() {
      return [];
    }
  };

  const url = await startServer(t, fakeDb);

  const response = await fetch(
    `${url}/events?q=xyz123`,
    {
      headers: { Accept: 'text/html' }
    }
  );

  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /No events found/);
  assert.match(html, /Try searching with a different keyword/);
});

test('Events page escapes potentially unsafe HTML', async (t) => {
  const fakeDb = {
    async findEvents() {
      return [
        {
          ...sampleEvents[0],
          title: '<script>alert(1)</script>'
        }
      ];
    }
  };

  const url = await startServer(t, fakeDb);

  const response = await fetch(`${url}/events`, {
    headers: { Accept: 'text/html' }
  });

  const html = await response.text();

  assert.equal(response.status, 200);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;/);
});

test('Events API handles database failures safely', async (t) => {
  const fakeDb = {
    async findEvents() {
      throw new Error('Internal database failure');
    }
  };

  const url = await startServer(t, fakeDb);

  const response = await fetch(`${url}/events`, {
    headers: { Accept: 'application/json' }
  });

  const data = await response.json();

  assert.equal(response.status, 500);
  assert.equal(
    data.error,
    'An internal server error occurred.'
  );
  assert.doesNotMatch(
    JSON.stringify(data),
    /Internal database failure/
  );
});

test('Root path redirects to the events page', async (t) => {
  const url = await startServer(t, {});

  const response = await fetch(url, {
    redirect: 'manual'
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/events');
});
