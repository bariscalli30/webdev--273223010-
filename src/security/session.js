import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';

const PgSessionStore = connectPgSimple(session);

export const SESSION_COOKIE_NAME = 'club.sid';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export function createPostgresSessionStore(
  pool,
  { pruneSessionInterval = 900 } = {}
) {
  return new PgSessionStore({
    pool,
    schemaName: 'public',
    tableName: 'session',
    createTableIfMissing: false,
    pruneSessionInterval,
    errorLog: () => {
      console.error('Session store operation failed.');
    }
  });
}

export function createSessionMiddleware({
  secret,
  store,
  secure = process.env.NODE_ENV === 'production'
}) {
  if (
    typeof secret !== 'string' ||
    Buffer.byteLength(secret, 'utf8') < 32
  ) {
    throw new Error(
      'SESSION_SECRET must contain at least 32 bytes.'
    );
  }

  if (!store) {
    throw new Error('A session store is required.');
  }

  return session({
    name: SESSION_COOKIE_NAME,
    secret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    cookie: {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_TTL_MS
    }
  });
}
