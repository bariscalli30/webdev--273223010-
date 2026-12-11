import test from 'node:test';
import assert from 'node:assert/strict';
import session from 'express-session';
import { createApp } from '../src/app.js';
import {
  createSessionMiddleware
} from '../src/security/session.js';

const TEST_SECRET = 'isolated-test-secret-not-for-production-123';

function createTestDatabase() {
  const users = new Map();

  const db = {
    async createUser(email, name, passwordHash) {
      for (const user of users.values()) {
        if (user.email === email) {
          return null;
        }
      }

      const user = {
        id: users.size + 1,
        email,
        name,
        password_hash: passwordHash,
        role: 'member',
        email_verified: false
      };

      users.set(user.id, user);

      const { password_hash, ...safeUser } = user;

      return safeUser;
    },

    async findUserByEmail(email) {
      return [...users.values()].find(
        user => user.email === email
      ) || null;
    },

    async findUserById(id) {
      const user = users.get(id);

      if (!user) {
        return null;
      }

      const { password_hash, ...safeUser } = user;

      return safeUser;
    },

    async healthCheck() {
      return true;
    },

    async findEvents() {
      return [];
    },

    async getEventById(id) {
      return {
        id,
        title: 'Test Event',
        capacity: 10
      };
    },

    async isUserRegistered() {
      return false;
    },

    async getRegistrationCount() {
      return 0;
    },

    async createRegistration(userId, eventId) {
      return {
        id: 1,
        user_id: userId,
        event_id: eventId
      };
    }
  };

  return { db, users };
}

async function startTestApp(t) {
  const { db, users } = createTestDatabase();

  const store = new session.MemoryStore();

  const sessionMiddleware = createSessionMiddleware({
    secret: TEST_SECRET,
    store,
    secure: false
  });

  const app = createApp(db, null, {
    sessionMiddleware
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

  async function request(
    path,
    {
      method = 'GET',
      cookie = '',
      body,
      csrfToken,
      accept = 'application/json',
      form = false
    } = {}
  ) {
    const headers = { Accept: accept };

    if (cookie) {
      headers.Cookie = cookie;
    }

    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    if (body !== undefined) {
      headers['Content-Type'] = form
        ? 'application/x-www-form-urlencoded'
        : 'application/json';
    }

    return fetch(baseUrl + path, {
      method,
      headers,
      redirect: 'manual',
      body: body === undefined
        ? undefined
        : form
          ? new URLSearchParams(body)
          : JSON.stringify(body)
    });
  }

  return { request, users };
}

function getCookie(response) {
  const value = response.headers.get('set-cookie');

  assert.ok(value, 'Expected a session cookie.');

  return value.split(';')[0];
}

function getHtmlToken(html) {
  const match = html.match(
    /name="_csrf"\s+value="([a-f0-9]{64})"/
  );

  assert.ok(match, 'Expected an HTML CSRF token.');

  return match[1];
}

const credentials = {
  email: 'session@example.test',
  name: 'Session Test User',
  password: 'TestPassword123!'
};

test('Session configuration rejects invalid settings', () => {
  assert.throws(
    () => createSessionMiddleware({
      secret: 'short',
      store: new session.MemoryStore()
    }),
    /SESSION_SECRET/
  );

  assert.throws(
    () => createSessionMiddleware({
      secret: TEST_SECRET
    }),
    /session store/
  );
});

test('Local authentication and CSRF protection work over HTTP', async t => {
  const { request, users } = await startTestApp(t);

  let response = await request('/health');
  assert.equal(response.status, 200);

  response = await request('/events');
  assert.equal(response.status, 200);

  response = await request('/account');
  assert.equal(response.status, 401);

  response = await request('/events/1/register', {
    method: 'POST'
  });
  assert.equal(response.status, 401);

  response = await request('/register');
  assert.equal(response.status, 200);

  const anonymousCookie = getCookie(response);
  const cookieHeader = response.headers.get('set-cookie');

  assert.match(cookieHeader, /HttpOnly/i);
  assert.match(cookieHeader, /SameSite=Lax/i);

  const { csrfToken } = await response.json();

  response = await request('/register', {
    method: 'POST',
    cookie: anonymousCookie,
    body: credentials
  });
  assert.equal(response.status, 403);

  response = await request('/register', {
    method: 'POST',
    cookie: anonymousCookie,
    csrfToken: 'a'.repeat(64),
    body: credentials
  });
  assert.equal(response.status, 403);

  response = await request('/register', {
    method: 'POST',
    cookie: anonymousCookie,
    csrfToken,
    body: credentials
  });
  assert.equal(response.status, 201);

  const registered = await response.json();

  assert.equal(registered.user.role, 'member');
  assert.equal('password_hash' in registered.user, false);

  response = await request('/register', {
    method: 'POST',
    cookie: anonymousCookie,
    csrfToken,
    body: credentials
  });
  assert.equal(response.status, 409);

  response = await request('/login', {
    method: 'POST',
    cookie: anonymousCookie,
    csrfToken,
    body: {
      ...credentials,
      password: 'WrongPassword!'
    }
  });
  assert.equal(response.status, 401);

  response = await request('/login', {
    method: 'POST',
    cookie: anonymousCookie,
    csrfToken,
    body: credentials
  });
  assert.equal(response.status, 200);

  const authenticatedCookie = getCookie(response);
  const loginResult = await response.json();

  assert.notEqual(authenticatedCookie, anonymousCookie);
  assert.notEqual(loginResult.csrfToken, csrfToken);

  response = await request('/account', {
    cookie: anonymousCookie
  });
  assert.equal(response.status, 401);

  response = await request('/account', {
    cookie: authenticatedCookie
  });
  assert.equal(response.status, 200);

  const account = await response.json();

  assert.equal(account.user.email, credentials.email);

  users.get(account.user.id).role = 'organizer';

  response = await request('/account', {
    cookie: authenticatedCookie
  });

  assert.equal(
    (await response.json()).user.role,
    'organizer'
  );

  response = await request('/events/1/register', {
    method: 'POST',
    cookie: authenticatedCookie
  });
  assert.equal(response.status, 403);

  response = await request('/events/1/register', {
    method: 'POST',
    cookie: authenticatedCookie,
    csrfToken: loginResult.csrfToken
  });
  assert.equal(response.status, 200);

  response = await request('/logout', {
    method: 'POST',
    cookie: authenticatedCookie
  });
  assert.equal(response.status, 403);

  response = await request('/logout', {
    method: 'POST',
    cookie: authenticatedCookie,
    csrfToken: loginResult.csrfToken
  });
  assert.equal(response.status, 200);

  response = await request('/account', {
    cookie: authenticatedCookie
  });
  assert.equal(response.status, 401);
});

test('HTML register, login, account and logout pages work', async t => {
  const { request } = await startTestApp(t);

  const accept = 'text/html';

  let response = await request('/account', { accept });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/login');

  response = await request('/register', { accept });
  assert.equal(response.status, 200);

  const anonymousCookie = getCookie(response);
  const registerHtml = await response.text();

  assert.match(registerHtml, /Create account/);

  const csrfToken = getHtmlToken(registerHtml);

  response = await request('/register', {
    method: 'POST',
    cookie: anonymousCookie,
    accept,
    form: true,
    body: {
      ...credentials,
      _csrf: csrfToken
    }
  });

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/login');

  response = await request('/login', {
    cookie: anonymousCookie,
    accept
  });

  assert.equal(response.status, 200);

  const loginHtml = await response.text();

  assert.match(loginHtml, /Sign in/);

  const loginToken = getHtmlToken(loginHtml);

  response = await request('/login', {
    method: 'POST',
    cookie: anonymousCookie,
    accept,
    form: true,
    body: {
      ...credentials,
      password: 'WrongPassword!',
      _csrf: loginToken
    }
  });

  assert.equal(response.status, 401);
  assert.match(
    await response.text(),
    /Invalid email or password/
  );

  response = await request('/login', {
    method: 'POST',
    cookie: anonymousCookie,
    accept,
    form: true,
    body: {
      ...credentials,
      _csrf: loginToken
    }
  });

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/account');

  const authenticatedCookie = getCookie(response);

  response = await request('/account', {
    cookie: authenticatedCookie,
    accept
  });

  assert.equal(response.status, 200);

  const accountHtml = await response.text();

  assert.match(accountHtml, /My account/);
  assert.match(accountHtml, /Session Test User/);

  const accountToken = getHtmlToken(accountHtml);

  response = await request('/login', {
    cookie: authenticatedCookie,
    accept
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/account');

  response = await request('/logout', {
    method: 'POST',
    cookie: authenticatedCookie,
    accept,
    form: true,
    body: {
      _csrf: accountToken
    }
  });

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/login');

  response = await request('/account', {
    cookie: authenticatedCookie,
    accept
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/login');
});
