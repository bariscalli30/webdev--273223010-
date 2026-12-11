import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/security/password.js';

test('1. Correct password verification', async () => {
  const password = 'CorrectPassword123!';
  const hash = await hashPassword(password);
  const isValid = await verifyPassword(password, hash);
  assert.strictEqual(isValid, true);
});

test('2. Incorrect password rejection', async () => {
  const password = 'CorrectPassword123!';
  const hash = await hashPassword(password);
  const isValid = await verifyPassword('WrongPassword123!', hash);
  assert.strictEqual(isValid, false);
});

test('3. Different salts and hashes for identical passwords', async () => {
  const password = 'IdenticalPassword123!';
  const hash1 = await hashPassword(password);
  const hash2 = await hashPassword(password);
  assert.notStrictEqual(hash1, hash2);

  // Verify that identical passwords produce different salt values explicitly
  const parts1 = hash1.split('$');
  const parts2 = hash2.split('$');
  const salt1 = parts1[4];
  const salt2 = parts2[4];
  assert.notStrictEqual(salt1, salt2);
  assert.strictEqual(salt1.length, 32);
  assert.strictEqual(salt2.length, 32);
});

test('4. Stored hashes do not contain plaintext passwords', async () => {
  const password = 'SecretPlaintextPassword';
  const hash = await hashPassword(password);
  assert.strictEqual(hash.includes(password), false);
});

test('5. Malformed stored hash rejection & additional regression tests', async () => {
  const password = 'Password123!';
  const validHash = await hashPassword(password);

  const parts = validHash.split('$');
  // parts: ['', 'scrypt', 'v=1', 'N=32768,r=8,p=3', saltHex, hashHex]

  const malformedCases = [
    'notahash',
    '$scrypt$incomplete',
    // Unsupported hash version v=2
    `$scrypt$v=2$N=32768,r=8,p=3$${parts[4]}$${parts[5]}`,
    // Missing hash version
    `$scrypt$N=32768,r=8,p=3$${parts[4]}$${parts[5]}`,
    // Unsupported but otherwise valid scrypt parameters N=16384
    `$scrypt$v=1$N=16384,r=8,p=3$${parts[4]}$${parts[5]}`,
    // Excessive scrypt parameters N=65536
    `$scrypt$v=1$N=65536,r=8,p=3$${parts[4]}$${parts[5]}`,
    // Malformed numeric parameter
    `$scrypt$v=1$N=32768invalid,r=8,p=3$${parts[4]}$${parts[5]}`,
    // Duplicate or additional parameters
    `$scrypt$v=1$N=32768,r=8,p=3,p=3$${parts[4]}$${parts[5]}`,
    `$scrypt$v=1$N=32768,r=8,p=3,extra=1$${parts[4]}$${parts[5]}`,
    // Reordered scrypt parameters
    `$scrypt$v=1$r=8,N=32768,p=3$${parts[4]}$${parts[5]}`,
    // Noncanonical numeric parameters containing leading zeros
    `$scrypt$v=1$N=032768,r=8,p=3$${parts[4]}$${parts[5]}`,
    // Invalid hexadecimal characters in salt (uppercase or non-hex 'g')
    `$scrypt$v=1$N=32768,r=8,p=3$0123456789ABCDEF0123456789ABCDEF$${parts[5]}`,
    `$scrypt$v=1$N=32768,r=8,p=3$g123456789abcdef0123456789abcdef$${parts[5]}`,
    // Invalid hexadecimal characters within the derived key
    `$scrypt$v=1$N=32768,r=8,p=3$${parts[4]}$0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF`,
    `$scrypt$v=1$N=32768,r=8,p=3$${parts[4]}$g123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`,
    // Salt too short (31 hex chars instead of 32)
    `$scrypt$v=1$N=32768,r=8,p=3$0123456789abcdef0123456789abcde$${parts[5]}`,
    // Salt too long (33 hex chars instead of 32)
    `$scrypt$v=1$N=32768,r=8,p=3$0123456789abcdef0123456789abcdef0$${parts[5]}`,
    // Derived hash too short (less than 128 hex chars)
    `$scrypt$v=1$N=32768,r=8,p=3$${parts[4]}$0123456789abcdef`,
    // Derived hash too long (more than 128 hex chars)
    `$scrypt$v=1$N=32768,r=8,p=3$${parts[4]}$${parts[5]}00`,
    // Oversized stored hash string exceeding 256 characters
    '$scrypt$v=1$N=32768,r=8,p=3$' + '0'.repeat(32) + '$' + '0'.repeat(300),
    // Valid generated hashes with trailing carriage returns, newlines, or whitespace
    validHash + '\r',
    validHash + '\n',
    validHash + ' ',
    ' ' + validHash,
    '\n' + validHash + '\n',
    null,
    undefined,
    12345,
    ''
  ];

  for (const mh of malformedCases) {
    const isValid = await verifyPassword(password, mh);
    assert.strictEqual(isValid, false, `Expected verification to fail for malformed hash: ${mh}`);
  }
});

test('6. Unsupported algorithm or version rejection', async () => {
  const password = 'Password123!';
  const unsupportedHash = '$bcrypt$v=1$N=32768,r=8,p=3$0123456789abcdef0123456789abcdef$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const isValid = await verifyPassword(password, unsupportedHash);
  assert.strictEqual(isValid, false);
});

test('7. Invalid input handling', async () => {
  await assert.rejects(async () => {
    await hashPassword(12345);
  }, TypeError);

  await assert.rejects(async () => {
    await hashPassword('');
  }, /cannot be empty/);

  const longPassword = 'a'.repeat(1025);
  await assert.rejects(async () => {
    await hashPassword(longPassword);
  }, /exceeds maximum length/);

  const validHash = await hashPassword('ValidPassword123!');
  assert.strictEqual(await verifyPassword(null, validHash), false);
  assert.strictEqual(await verifyPassword('ValidPassword123!', null), false);
  assert.strictEqual(await verifyPassword('', validHash), false);

  // Password exceeding maximum length during verification
  assert.strictEqual(await verifyPassword('a'.repeat(1025), validHash), false);
});

test('8. Unicode password support', async () => {
  const password = '🔒 Passwörd with 🚀 Unicode ⚡';
  const hash = await hashPassword(password);
  const isValid = await verifyPassword(password, hash);
  assert.strictEqual(isValid, true);
  const isInvalid = await verifyPassword('🔒 Different 🚀 Unicode ⚡', hash);
  assert.strictEqual(isInvalid, false);
});
