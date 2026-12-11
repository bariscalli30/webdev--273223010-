import crypto from 'node:crypto';
import util from 'node:util';

const scryptAsync = util.promisify(crypto.scrypt);

const VERSION = 1;
const N = 32768;
const r = 8;
const p = 3;
const MAXMEM = 64 * 1024 * 1024; // 64 MB
const SALT_LENGTH = 16; // 16 bytes -> 32 lowercase hex characters
const KEY_LENGTH = 64;  // 64 bytes -> 128 lowercase hex characters
const MAX_PASSWORD_LENGTH = 1024; // Note: JavaScript string length measures UTF-16 code units. Passwords are not silently truncated or normalized.

const CANONICAL_PREFIX = `$scrypt$v=${VERSION}$N=${N},r=${r},p=${p}$`;
const STORED_HASH_REGEX = /^\$scrypt\$v=1\$N=32768,r=8,p=3\$([0-9a-f]{32})\$([0-9a-f]{128})$/;
const MAX_STORED_HASH_LENGTH = 256;

/**
 * Hashes a password using asynchronous scrypt with a random salt and exact approved parameters.
 * Format: $scrypt$v=1$N=32768,r=8,p=3$<salt_hex>$<hash_hex>
 */
export async function hashPassword(password) {
  if (typeof password !== 'string') {
    throw new TypeError('Password must be a string.');
  }
  if (password.length === 0) {
    throw new Error('Password cannot be empty.');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password exceeds maximum length of ${MAX_PASSWORD_LENGTH} code units.`);
  }

  const salt = crypto.randomBytes(SALT_LENGTH);
  const derivedKey = await scryptAsync(password, salt, KEY_LENGTH, {
    N,
    r,
    p,
    maxmem: MAXMEM
  });

  return `${CANONICAL_PREFIX}${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

/**
 * Verifies a password against a stored scrypt hash using strict canonical format validation
 * and constant-time comparison.
 */
export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  if (storedHash.length > MAX_STORED_HASH_LENGTH) {
    return false;
  }

  const match = STORED_HASH_REGEX.exec(storedHash);
  if (!match) {
    return false;
  }

  const saltHex = match[1];
  const hashHex = match[2];

  let salt, expectedHash;
  try {
    salt = Buffer.from(saltHex, 'hex');
    expectedHash = Buffer.from(hashHex, 'hex');
  } catch {
    return false;
  }

  if (salt.length !== SALT_LENGTH || expectedHash.length !== KEY_LENGTH) {
    return false;
  }

  try {
    const derivedKey = await scryptAsync(password, salt, KEY_LENGTH, {
      N,
      r,
      p,
      maxmem: MAXMEM
    });

    if (derivedKey.length !== expectedHash.length) {
      return false;
    }

    return crypto.timingSafeEqual(derivedKey, expectedHash);
  } catch {
    return false;
  }
}
