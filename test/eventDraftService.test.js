import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EventDraftService
} from '../src/services/posterService.js';

const input = {
  title: 'Web Development Workshop',
  club: 'Computer Science Club',
  notes: 'HTML, CSS and JavaScript for beginners.'
};

const validResult = {
  description: 'Learn web development with our club.',
  tags: ['Programming', 'Workshop']
};

function fakeResponse(result) {
  return async () => ({
    ok: true,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify(result)
          }]
        }
      }]
    })
  });
}

test('Event draft returns a deterministic fallback without an API key', async () => {
  const service = new EventDraftService(undefined, '');

  const first = await service.draftEvent(input);
  const second = await service.draftEvent(input);

  assert.equal(first.source, 'fallback');
  assert.deepEqual(first, second);
  assert.ok(first.description.includes(input.title));
});

test('Event draft accepts valid model output', async () => {
  const service = new EventDraftService(
    async (url, options) => {
      assert.match(url, /gemini-3.5-flash-lite/);
      assert.equal(options.headers['x-goog-api-key'], 'fake-key');
      assert.equal(options.redirect, 'error');
      assert.ok(options.body.includes(input.title));

      return fakeResponse(validResult)();
    },
    'fake-key'
  );

  assert.deepEqual(await service.draftEvent(input), {
    ...validResult,
    source: 'model'
  });
});

test('Event draft handles provider errors and rate limits', async () => {
  for (const status of [429, 500, 503]) {
    const service = new EventDraftService(
      async () => ({ ok: false, status }),
      'fake-key'
    );

    assert.equal(
      (await service.draftEvent(input)).source,
      'fallback'
    );
  }
});

test('Event draft handles timeout and network failures', async () => {
  const service = new EventDraftService(
    async () => {
      throw new Error('Timeout');
    },
    'fake-key'
  );

  assert.equal(
    (await service.draftEvent(input)).source,
    'fallback'
  );
});

test('Event draft handles malformed JSON and missing responses', async () => {
  for (const data of [
    {},
    { candidates: [] },
    {
      candidates: [{
        content: {
          parts: [{ text: 'invalid JSON' }]
        }
      }]
    }
  ]) {
    const service = new EventDraftService(
      async () => ({
        ok: true,
        json: async () => data
      }),
      'fake-key'
    );

    assert.equal(
      (await service.draftEvent(input)).source,
      'fallback'
    );
  }
});

test('Event draft rejects invalid descriptions and tags', async () => {
  const invalidResults = [
    { ...validResult, description: 123 },
    { ...validResult, description: ' ' },
    { ...validResult, description: 'a'.repeat(1001) },
    { ...validResult, tags: null },
    { ...validResult, tags: [] },
    { ...validResult, tags: Array(6).fill('tag') },
    { ...validResult, tags: [123] },
    { ...validResult, tags: [' '] },
    { ...validResult, tags: ['a'.repeat(41)] }
  ];

  for (const result of invalidResults) {
    const service = new EventDraftService(
      fakeResponse(result),
      'fake-key'
    );

    assert.equal(
      (await service.draftEvent(input)).source,
      'fallback'
    );
  }
});

test('Event draft supports default API configuration', () => {
  const service = new EventDraftService();
  assert.equal(service.apiClient, globalThis.fetch);
  assert.equal(service.apiKey, process.env.GEMINI_API_KEY);
});
