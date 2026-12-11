import crypto from 'node:crypto';

function validToken(value) {
  return typeof value === 'string' &&
    value.length === 64 &&
    /^[a-f0-9]{64}$/.test(value);
}

export function getCsrfToken(req) {
  if (!req.session) {
    throw new Error('Session is required for CSRF protection.');
  }

  if (!validToken(req.session.csrfToken)) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  return req.session.csrfToken;
}

export function requireCsrf(req, res, next) {
  const expected = req.session?.csrfToken;

  const provided =
    req.get('x-csrf-token') ?? req.body?._csrf;

  if (!validToken(expected) || !validToken(provided)) {
    return res.status(403).json({
      error: 'Invalid security token. Refresh the page and try again.'
    });
  }

  const expectedBuffer = Buffer.from(expected, 'hex');
  const providedBuffer = Buffer.from(provided, 'hex');

  if (!crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
    return res.status(403).json({
      error: 'Invalid security token. Refresh the page and try again.'
    });
  }

  return next();
}
