import test from 'node:test';
import assert from 'node:assert';
import { PosterService } from '../src/services/posterService.js';

test('PosterService uses fake client and fallback on failure or timeout', async () => {
  // Pass in a fake client (mock/stub/double) without calling the network
  const fakeClient = async () => {
    throw new Error('Network timeout or rate limit exceeded');
  };

  const service = new PosterService(fakeClient, 'test-api-key');
  const result = await service.processPoster(Buffer.from('fake-image-bytes'));

  assert.strictEqual(result.title, 'Untitled Event');
  assert.ok(result.date);
  assert.strictEqual(result.location, 'To be announced');
});

test('PosterService successfully parses model output using a fake client stub', async () => {
  const fakeClient = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{
        content: { parts: [{ text: 'Title: Community BBQ' }] }
      }]
    })
  });

  const service = new PosterService(fakeClient, 'test-api-key');
  const result = await service.processPoster(Buffer.from('fake-image-bytes'));

  assert.strictEqual(result.title, 'Community BBQ');
});
