import test from 'node:test';
import assert from 'node:assert/strict';
import session from 'express-session';

import { createApp } from '../src/app.js';
import {
  createSessionMiddleware
} from '../src/security/session.js';
import {
  hashPassword
} from '../src/security/password.js';

const config = {
  clientId: 'test-client-id',
  clientSecret: 'fake-test-secret',
  callbackUrl:
    'https://example.test/auth/github/callback'
};

const password = 'TestPassword2026!';

async function setup(t, options = {}) {
  const calls = [];
  const databaseCalls = [];

  const localUser = {
    id: 1,
    email: 'student@example.test',
    name: 'Test Student',
    role: 'member',
    email_verified: false
  };

  const githubUser = {
    id: 2,
    email: 'student@example.test',
    name: 'GitHub Student',
    role: 'member',
    email_verified: true
  };

  const passwordHash = options.linkRequired
    ? await hashPassword(password)
    : null;

  const claimedStates = new Set();

  const db = {
    async claimGitHubOAuthState(sessionId, state) {
      const key = `${sessionId}:${state}`;

      if (claimedStates.has(key)) {
        return false;
      }

      claimedStates.add(key);
      return true;
    },

    async findUserByEmail(email) {
      if (email === localUser.email && passwordHash) {
        return {
          ...localUser,
          password_hash: passwordHash
        };
      }

      return null;
    },

    async findUserById(id) {
      if (id === localUser.id) {
        return { ...localUser };
      }

      if (id === githubUser.id) {
        return { ...githubUser };
      }

      return null;
    },

    async resolveGitHubUser(identity, linkUserId = null) {
      databaseCalls.push({ identity, linkUserId });

      if (options.linkRequired && linkUserId === null) {
        return { status: 'link_required' };
      }

      if (options.conflict) {
        return { status: 'conflict' };
      }

      if (linkUserId === localUser.id) {
        localUser.email_verified = true;

        return {
          status: 'signed_in',
          user: { ...localUser }
        };
      }

      return {
        status: 'signed_in',
        user: { ...githubUser }
      };
    },

    async findEvents() {
      return [];
    },

    async healthCheck() {
      return true;
    }
  };

  const fakeFetch = async (url, requestOptions) => {
    calls.push(url);

    if (options.providerFailure) {
      throw new Error('Fake provider failure');
    }

    if (url === 'https://github.com/login/oauth/access_token') {
      assert.equal(requestOptions.method, 'POST');

      assert.equal(
        requestOptions.body.get('client_secret'),
        config.clientSecret
      );

      assert.match(
        requestOptions.body.get('code_verifier'),
        /^[A-Za-z0-9_-]{43}$/
      );

      return {
        ok: true,
        json: async () => ({
          access_token: 'fake-access-token'
        })
      };
    }

    assert.equal(
      requestOptions.headers.Authorization,
      'Bearer fake-access-token'
    );

    if (url === 'https://api.github.com/user') {
      return {
        ok: true,
        json: async () => ({
          id: 12345,
          name: 'GitHub Student',
          login: 'teststudent'
        })
      };
    }

    if (url === 'https://api.github.com/user/emails') {
      return {
        ok: true,
        json: async () => [{
          email: 'student@example.test',
          primary: true,
          verified: !options.unverified
        }]
      };
    }

    throw new Error('Unexpected provider request');
  };

  const sessionMiddleware = createSessionMiddleware({
    secret: 'isolated-oauth-http-test-secret-123456',
    store: new session.MemoryStore(),
    secure: false
  });

  const app = createApp(db, null, {
    sessionMiddleware,
    githubConfig: options.disabled ? null : config,
    githubFetch: fakeFetch
  });

  const server = await new Promise(resolve => {
    const instance = app.listen(
      0,
      '127.0.0.1',
      () => resolve(instance)
    );
  });

  t.after(async () => {
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
  });

  const baseUrl =
    `http://127.0.0.1:${server.address().port}`;

  async function request(path, options = {}) {
    const {
      method = 'GET',
      cookie,
      csrfToken,
      body,
      accept = 'application/json'
    } = options;

    const headers = { Accept: accept };

    if (cookie) {
      headers.Cookie = cookie;
    }

    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    return fetch(baseUrl + path, {
      method,
      headers,
      redirect: 'manual',
      body: body === undefined
        ? undefined
        : JSON.stringify(body)
    });
  }

  return { request, calls, databaseCalls };
}

function getCookie(response) {
  const value = response.headers.get('set-cookie');

  assert.ok(value, 'Expected session cookie');

  return value.split(';')[0];
}

async function begin(request) {
  const login = await request('/login');

  assert.equal(login.status, 200);

  const cookie = getCookie(login);
  const { csrfToken } = await login.json();

  const response = await request('/auth/github/start', {
    method: 'POST',
    cookie,
    csrfToken
  });

  assert.equal(response.status, 303);

  const url = new URL(response.headers.get('location'));

  assert.equal(url.hostname, 'github.com');

  assert.equal(
    url.searchParams.get('code_challenge_method'),
    'S256'
  );

  assert.equal(
    url.searchParams.has('client_secret'),
    false
  );

  return {
    cookie,
    state: url.searchParams.get('state')
  };
}

function callbackPath(state) {
  return '/auth/github/callback?' +
    new URLSearchParams({
      state,
      code: 'fake-authorization-code'
    });
}

test('GitHub login button is displayed only when configured', async t => {
  const enabled = await setup(t);

  let response = await enabled.request('/login', {
    accept: 'text/html'
  });

  assert.match(
    await response.text(),
    /Continue with GitHub/
  );

  const disabled = await setup(t, {
    disabled: true
  });

  response = await disabled.request('/login', {
    accept: 'text/html'
  });

  assert.doesNotMatch(
    await response.text(),
    /Continue with GitHub/
  );

  response = await disabled.request('/auth/github/start', {
    method: 'POST'
  });

  assert.equal(response.status, 404);
});

test('GitHub OAuth signs in a user and regenerates the session', async t => {
  const {
    request,
    calls,
    databaseCalls
  } = await setup(t);

  const { cookie, state } = await begin(request);

  const callback = await request(callbackPath(state), {
    cookie
  });

  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('location'), '/account');

  const authenticatedCookie = getCookie(callback);

  assert.notEqual(authenticatedCookie, cookie);

  assert.deepEqual(calls, [
    'https://github.com/login/oauth/access_token',
    'https://api.github.com/user',
    'https://api.github.com/user/emails'
  ]);

  assert.equal(databaseCalls.length, 1);

  assert.equal(
    databaseCalls[0].identity.providerUserId,
    '12345'
  );

  const account = await request('/account', {
    cookie: authenticatedCookie
  });

  assert.equal(account.status, 200);

  const result = await account.json();

  assert.equal(result.user.id, 2);
  assert.equal(result.user.email_verified, true);
  assert.equal('password_hash' in result.user, false);

  const oldSession = await request('/account', {
    cookie
  });

  assert.equal(oldSession.status, 401);

  const replay = await request(callbackPath(state), {
    cookie
  });

  assert.equal(replay.status, 400);
  assert.equal(calls.length, 3);

  const logout = await request('/logout', {
    method: 'POST',
    cookie: authenticatedCookie,
    csrfToken: result.csrfToken
  });

  assert.equal(logout.status, 200);
});

test('OAuth rejects missing CSRF tokens and invalid state', async t => {
  const { request, calls } = await setup(t);

  const forbidden = await request('/auth/github/start', {
    method: 'POST'
  });

  assert.equal(forbidden.status, 403);

  const { cookie, state } = await begin(request);

  const invalid = await request(
    callbackPath('invalid-state'),
    { cookie }
  );

  assert.equal(invalid.status, 400);

  const reused = await request(callbackPath(state), {
    cookie
  });

  assert.equal(reused.status, 400);
  assert.equal(calls.length, 0);
});

test('OAuth handles cancellation and provider failures', async t => {
  const {
    request,
    calls
  } = await setup(t, {
    providerFailure: true
  });

  let flow = await begin(request);

  let response = await request(
    '/auth/github/callback?' +
      new URLSearchParams({
        state: flow.state,
        error: 'access_denied'
      }),
    { cookie: flow.cookie }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);

  flow = await begin(request);

  response = await request(callbackPath(flow.state), {
    cookie: flow.cookie
  });

  assert.equal(response.status, 502);

  const result = await response.json();

  assert.match(
    result.error,
    /temporarily unavailable/
  );

  assert.doesNotMatch(
    JSON.stringify(result),
    /Fake provider failure/
  );
});

test('OAuth rejects an unverified GitHub email', async t => {
  const {
    request,
    databaseCalls
  } = await setup(t, {
    unverified: true
  });

  const { cookie, state } = await begin(request);

  const response = await request(callbackPath(state), {
    cookie
  });

  assert.equal(response.status, 400);
  assert.equal(databaseCalls.length, 0);
});

test('Existing account requires password verification before linking', async t => {
  const {
    request,
    databaseCalls
  } = await setup(t, {
    linkRequired: true
  });

  const { cookie, state } = await begin(request);

  const callback = await request(callbackPath(state), {
    cookie
  });

  assert.equal(callback.status, 303);

  assert.equal(
    callback.headers.get('location'),
    '/auth/github/link'
  );

  const linkCookie = getCookie(callback);

  assert.notEqual(linkCookie, cookie);

  const anonymous = await request('/account', {
    cookie: linkCookie
  });

  assert.equal(anonymous.status, 401);

  const linkPage = await request('/auth/github/link', {
    cookie: linkCookie,
    accept: 'text/html'
  });

  assert.equal(linkPage.status, 200);

  const html = await linkPage.text();

  assert.match(html, /Link your GitHub account/);

  const tokenMatch = html.match(
    /name="_csrf"\s+value="([a-f0-9]{64})"/
  );

  assert.ok(tokenMatch);

  const csrfToken = tokenMatch[1];

  const wrongPassword = await request('/auth/github/link', {
    method: 'POST',
    cookie: linkCookie,
    csrfToken,
    body: {
      email: 'student@example.test',
      password: 'WrongPassword!'
    }
  });

  assert.equal(wrongPassword.status, 401);
  assert.equal(databaseCalls.length, 1);

  const correctPassword = await request('/auth/github/link', {
    method: 'POST',
    cookie: linkCookie,
    csrfToken,
    body: {
      email: 'student@example.test',
      password
    }
  });

  assert.equal(correctPassword.status, 303);

  assert.equal(
    correctPassword.headers.get('location'),
    '/account'
  );

  assert.equal(databaseCalls.length, 2);
  assert.equal(databaseCalls[1].linkUserId, 1);

  const authenticatedCookie = getCookie(correctPassword);

  assert.notEqual(authenticatedCookie, linkCookie);

  const account = await request('/account', {
    cookie: authenticatedCookie
  });

  assert.equal(account.status, 200);

  const result = await account.json();

  assert.equal(result.user.id, 1);
  assert.equal(result.user.email_verified, true);

  const oldSession = await request('/account', {
    cookie: linkCookie
  });

  assert.equal(oldSession.status, 401);
});

test('Concurrent OAuth callbacks can consume state only once', async t => {
  const { request, calls, databaseCalls } = await setup(t);
  const { cookie, state } = await begin(request);

  const responses = await Promise.all([
    request(callbackPath(state), { cookie }),
    request(callbackPath(state), { cookie })
  ]);

  assert.deepEqual(
    responses.map(r => r.status).sort(),
    [303, 400]
  );

  assert.equal(calls.length, 3);
  assert.equal(databaseCalls.length, 1);
});
