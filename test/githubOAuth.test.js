import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import {
  getGitHubConfig,
  beginGitHubOAuth,
  consumeGitHubState,
  exchangeGitHubCode,
  fetchGitHubIdentity
} from '../src/security/githubOAuth.js';

const config = {
  clientId: 'test-client-id',
  clientSecret: 'fake-test-secret',
  callbackUrl:
    'https://example.test/auth/github/callback'
};

test('GitHub configuration validates the callback URL', () => {
  assert.equal(getGitHubConfig({}), null);

  const env = {
    GITHUB_CLIENT_ID: config.clientId,
    GITHUB_CLIENT_SECRET: config.clientSecret,
    GITHUB_CALLBACK_URL: config.callbackUrl
  };

  assert.deepEqual(getGitHubConfig(env), config);

  for (const url of [
    'invalid-url',
    'http://example.test/auth/github/callback',
    'https://example.test/wrong-path',
    'https://example.test/auth/github/callback?test=1'
  ]) {
    assert.throws(
      () => getGitHubConfig({
        ...env,
        GITHUB_CALLBACK_URL: url
      }),
      /Invalid GitHub callback/
    );
  }
});

test('GitHub OAuth generates state and PKCE S256', () => {
  const session = {};

  const url = new URL(
    beginGitHubOAuth(session, config)
  );

  assert.equal(url.hostname, 'github.com');
  assert.equal(url.pathname, '/login/oauth/authorize');

  assert.equal(
    url.searchParams.get('state'),
    session.githubOAuth.state
  );

  assert.equal(
    url.searchParams.get('code_challenge_method'),
    'S256'
  );

  const expectedChallenge = crypto
    .createHash('sha256')
    .update(session.githubOAuth.verifier)
    .digest('base64url');

  assert.equal(
    url.searchParams.get('code_challenge'),
    expectedChallenge
  );

  assert.equal(
    url.searchParams.get('client_secret'),
    null
  );

  assert.equal(
    url.searchParams.get('redirect_uri'),
    config.callbackUrl
  );
});

test('GitHub state is consumed once and rejects invalid requests', () => {
  const session = {};

  beginGitHubOAuth(session, config);

  const { state, verifier } = session.githubOAuth;

  assert.equal(
    consumeGitHubState(session, state),
    verifier
  );

  assert.throws(
    () => consumeGitHubState(session, state),
    /Invalid or expired/
  );

  beginGitHubOAuth(session, config);

  assert.throws(
    () => consumeGitHubState(session, 'wrong-state'),
    /Invalid or expired/
  );

  beginGitHubOAuth(session, config);

  session.githubOAuth.createdAt -= 11 * 60 * 1000;

  assert.throws(
    () => consumeGitHubState(
      session,
      session.githubOAuth.state
    ),
    /Invalid or expired/
  );
});

test('GitHub token exchange sends the PKCE verifier', async () => {
  const verifier = 'a'.repeat(43);

  const fakeFetch = async (url, options) => {
    assert.equal(
      url,
      'https://github.com/login/oauth/access_token'
    );

    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body.get('code'), 'test-code');

    assert.equal(
      options.body.get('code_verifier'),
      verifier
    );

    assert.equal(
      options.body.get('client_secret'),
      config.clientSecret
    );

    assert.equal(
      options.body.get('redirect_uri'),
      config.callbackUrl
    );

    return {
      ok: true,
      json: async () => ({
        access_token: 'fake-access-token'
      })
    };
  };

  assert.equal(
    await exchangeGitHubCode(
      config,
      'test-code',
      verifier,
      fakeFetch
    ),
    'fake-access-token'
  );

  await assert.rejects(
    () => exchangeGitHubCode(
      config,
      '',
      verifier,
      fakeFetch
    ),
    /Invalid GitHub authorization code/
  );
});

test('GitHub token exchange handles provider failures safely', async () => {
  const verifier = 'a'.repeat(43);

  await assert.rejects(
    () => exchangeGitHubCode(
      config,
      'test-code',
      verifier,
      async () => {
        throw new Error('Sensitive provider error');
      }
    ),
    {
      message: 'GitHub sign-in is temporarily unavailable.'
    }
  );

  await assert.rejects(
    () => exchangeGitHubCode(
      config,
      'test-code',
      verifier,
      async () => ({
        ok: true,
        json: async () => ({
          error: 'bad_verification_code'
        })
      })
    ),
    /GitHub authorization could not be completed/
  );
});

test('GitHub identity requires a verified primary email', async () => {
  const fakeFetch = async (url, options) => {
    assert.equal(
      options.headers.Authorization,
      'Bearer fake-token'
    );

    return {
      ok: true,
      json: async () => {
        if (url.endsWith('/user/emails')) {
          return [
            {
              email: 'unverified@example.test',
              primary: false,
              verified: false
            },
            {
              email: 'STUDENT@example.test',
              primary: true,
              verified: true
            }
          ];
        }

        return {
          id: 12345,
          login: 'teststudent',
          name: 'Test Student'
        };
      }
    };
  };

  const identity = await fetchGitHubIdentity(
    'fake-token',
    fakeFetch
  );

  assert.deepEqual(identity, {
    provider: 'github',
    providerUserId: '12345',
    email: 'student@example.test',
    name: 'Test Student',
    emailVerified: true
  });
});

test('GitHub rejects unverified email addresses', async () => {
  const fakeFetch = async url => ({
    ok: true,
    json: async () => url.endsWith('/user/emails')
      ? [{
          email: 'student@example.test',
          primary: true,
          verified: false
        }]
      : {
          id: 12345,
          login: 'student'
        }
  });

  await assert.rejects(
    () => fetchGitHubIdentity(
      'fake-token',
      fakeFetch
    ),
    /verified primary GitHub email is required/
  );
});
