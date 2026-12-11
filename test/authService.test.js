import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthService, AuthError } from '../src/services/authService.js';

const VALID_HASH = `$scrypt$v=1$N=32768,r=8,p=3$${'a'.repeat(32)}$${'b'.repeat(128)}`;

const validInput = {
  email: 'student@example.test',
  name: 'Test Student',
  password: 'TestPassword123!'
};

const sampleUser = {
  id: 1,
  email: 'student@example.test',
  name: 'Test Student',
  role: 'member',
  email_verified: false,
  password_hash: VALID_HASH
};

function createService(dbOverrides = {}, passwordOverrides = {}) {
  const db = {
    createUser: async () => ({ ...sampleUser }),
    findUserByEmail: async () => ({ ...sampleUser }),
    ...dbOverrides
  };

  const passwords = {
    hashPassword: async () => VALID_HASH,
    verifyPassword: async () => true,
    ...passwordOverrides
  };

  return new AuthService(db, passwords);
}

function expectStatus(status) {
  return error => {
    assert.ok(error instanceof AuthError);
    assert.equal(error.status, status);
    return true;
  };
}

test('Register creates a normalized account without exposing the hash', async () => {
  let saved;

  const service = createService({
    createUser: async (email, name, passwordHash) => {
      saved = { email, name, passwordHash };
      return { ...sampleUser, email, name };
    }
  });

  const user = await service.register({
    email: ' STUDENT@EXAMPLE.TEST ',
    name: ' Test Student ',
    password: validInput.password,
    role: 'organizer'
  });

  assert.deepEqual(saved, {
    email: 'student@example.test',
    name: 'Test Student',
    passwordHash: VALID_HASH
  });

  assert.equal(user.id, 1);
  assert.equal(user.role, 'member');
  assert.equal(user.email_verified, false);
  assert.equal('password_hash' in user, false);
});

test('Register rejects invalid email addresses', async () => {
  const service = createService();

  await assert.rejects(
    () => service.register(),
    expectStatus(400)
  );

  for (const email of [
    '',
    null,
    123,
    'invalid-email',
    `${'a'.repeat(256)}@example.test`
  ]) {
    await assert.rejects(
      () => service.register({ ...validInput, email }),
      expectStatus(400)
    );
  }
});

test('Register rejects invalid names and passwords', async () => {
  const service = createService();

  for (const name of ['', '   ', null, 'a'.repeat(256)]) {
    await assert.rejects(
      () => service.register({ ...validInput, name }),
      expectStatus(400)
    );
  }

  for (const password of [
    '',
    null,
    123,
    'short',
    'a'.repeat(1025)
  ]) {
    await assert.rejects(
      () => service.register({ ...validInput, password }),
      expectStatus(400)
    );
  }
});

test('Register rejects duplicate accounts', async () => {
  const service = createService({
    createUser: async () => null
  });

  await assert.rejects(
    () => service.register(validInput),
    expectStatus(409)
  );
});

test('Login accepts correct credentials without exposing the hash', async () => {
  const service = createService();

  const user = await service.login({
    email: ' STUDENT@EXAMPLE.TEST ',
    password: validInput.password
  });

  assert.equal(user.id, 1);
  assert.equal(user.email, sampleUser.email);
  assert.equal(user.role, 'member');
  assert.equal('password_hash' in user, false);
});

test('Login rejects invalid credentials', async () => {
  const service = createService();

  await assert.rejects(
    () => service.login(),
    expectStatus(401)
  );

  for (const input of [
    { ...validInput, email: 'invalid' },
    { ...validInput, password: '' },
    { ...validInput, password: null },
    { ...validInput, password: 'a'.repeat(1025) }
  ]) {
    await assert.rejects(
      () => service.login(input),
      expectStatus(401)
    );
  }

  const wrongPassword = createService({}, {
    verifyPassword: async () => false
  });

  await assert.rejects(
    () => wrongPassword.login(validInput),
    expectStatus(401)
  );
});

test('Login performs dummy verification for unknown users or invalid hashes', async () => {
  for (const user of [
    null,
    { ...sampleUser, password_hash: null },
    { ...sampleUser, password_hash: 'invalid-hash' }
  ]) {
    let checkedHash;

    const service = createService({
      findUserByEmail: async () => user
    }, {
      verifyPassword: async (password, hash) => {
        checkedHash = hash;
        return true;
      }
    });

    await assert.rejects(
      () => service.login(validInput),
      expectStatus(401)
    );

    assert.equal(
      checkedHash,
      `$scrypt$v=1$N=32768,r=8,p=3$${'0'.repeat(32)}$${'0'.repeat(128)}`
    );
  }
});

test('Password operation limit prevents excessive concurrent work', async () => {
  const service = createService();

  let release;

  const pending = new Promise(resolve => {
    release = resolve;
  });

  const first = service.passwordOperation(() => pending);
  const second = service.passwordOperation(() => pending);

  try {
    await assert.rejects(
      () => service.passwordOperation(async () => true),
      expectStatus(429)
    );
  } finally {
    release();
    await Promise.all([first, second]);
  }

  assert.equal(service.activePasswordOperations, 0);

  await assert.rejects(
    () => service.passwordOperation(async () => {
      throw new Error('Test failure');
    }),
    /Test failure/
  );

  assert.equal(service.activePasswordOperations, 0);

  assert.equal(
    await service.passwordOperation(async () => true),
    true
  );
});

test('AuthService works with real password hashing and verification', async () => {
  let storedUser;

  const db = {
    createUser: async (email, name, passwordHash) => {
      storedUser = {
        id: 1,
        email,
        name,
        role: 'member',
        email_verified: false,
        password_hash: passwordHash
      };

      return storedUser;
    },

    findUserByEmail: async () => storedUser
  };

  const service = new AuthService(db);

  await service.register(validInput);

  assert.notEqual(storedUser.password_hash, validInput.password);

  const user = await service.login(validInput);

  assert.equal(user.id, 1);
  assert.equal('password_hash' in user, false);

  await assert.rejects(
    () => service.login({
      ...validInput,
      password: 'IncorrectPassword!'
    }),
    expectStatus(401)
  );
});
