import { hashPassword, verifyPassword } from '../security/password.js';

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

const HASH_PATTERN = /^\$scrypt\$v=1\$N=32768,r=8,p=3\$[0-9a-f]{32}\$[0-9a-f]{128}$/;

const DUMMY_HASH = `$scrypt$v=1$N=32768,r=8,p=3$${'0'.repeat(32)}$${'0'.repeat(128)}`;

export class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function normalizeEmail(value) {
  const email = typeof value === 'string'
    ? value.trim().toLowerCase()
    : '';

  if (email.length > 255 || !EMAIL_PATTERN.test(email)) {
    return '';
  }

  return email;
}

function validPassword(value, minLength) {
  return typeof value === 'string' &&
    value.length >= minLength &&
    value.length <= 1024;
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    email_verified: user.email_verified
  };
}

export class AuthService {
  constructor(db, passwords = { hashPassword, verifyPassword }) {
    this.db = db;
    this.passwords = passwords;
    this.activePasswordOperations = 0;
  }

  async passwordOperation(operation) {
    if (this.activePasswordOperations >= 2) {
      throw new AuthError(
        429,
        'Authentication is busy. Please try again.'
      );
    }

    this.activePasswordOperations++;

    try {
      return await operation();
    } finally {
      this.activePasswordOperations--;
    }
  }

  async register({ email, name, password } = {}) {
    const normalizedEmail = normalizeEmail(email);

    const normalizedName = typeof name === 'string'
      ? name.trim()
      : '';

    if (!normalizedEmail) {
      throw new AuthError(400, 'Enter a valid email address.');
    }

    if (!normalizedName || normalizedName.length > 255) {
      throw new AuthError(
        400,
        'Enter a name between 1 and 255 characters.'
      );
    }

    if (!validPassword(password, 12)) {
      throw new AuthError(
        400,
        'Use a password between 12 and 1024 characters.'
      );
    }

    const passwordHash = await this.passwordOperation(
      () => this.passwords.hashPassword(password)
    );

    const user = await this.db.createUser(
      normalizedEmail,
      normalizedName,
      passwordHash
    );

    if (!user) {
      throw new AuthError(
        409,
        'Unable to create an account with those details.'
      );
    }

    return publicUser(user);
  }

  async login({ email, password } = {}) {
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !validPassword(password, 1)) {
      throw new AuthError(401, 'Invalid email or password.');
    }

    const user = await this.db.findUserByEmail(normalizedEmail);
    const storedHash = user?.password_hash;

    const hasHash = typeof storedHash === 'string' &&
      HASH_PATTERN.test(storedHash);

    const matches = await this.passwordOperation(
      () => this.passwords.verifyPassword(
        password,
        hasHash ? storedHash : DUMMY_HASH
      )
    );

    if (!hasHash || !matches) {
      throw new AuthError(401, 'Invalid email or password.');
    }

    return publicUser(user);
  }
}
