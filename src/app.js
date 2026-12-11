import { EventDraftService } from './services/posterService.js';
import { createEventDraftRouter } from './routes/eventDraft.js';
import express from 'express';
import { createEventRouter } from './routes/events.js';
import { createAuthRouter } from './routes/auth.js';
import { EventService } from './services/eventService.js';
import { AuthService } from './services/authService.js';
import { createGitHubOAuthRouter } from './routes/githubOAuth.js';
import { getGitHubConfig } from './security/githubOAuth.js';
import {
  loadAuthenticatedUser
} from './middleware/auth.js';
import {
  createPostgresSessionStore,
  createSessionMiddleware
} from './security/session.js';
import { validateEnv } from './config.js';
import { db, pool } from './db.js';

export function createApp(
  database,
  user = null,
  {
    sessionMiddleware = null,
    trustProxy = false,
    githubConfig = null,
    githubFetch = globalThis.fetch
  } = {}
) {
  const app = express();

  app.disable('x-powered-by');

  if (trustProxy) {
    app.set('trust proxy', trustProxy);
  }

  app.use(express.json({ limit: '32kb' }));

  app.use(express.urlencoded({
    extended: false,
    limit: '32kb'
  }));

  app.get('/', (req, res) => {
    return res.redirect('/events');
  });

  app.get('/health', async (req, res) => {
    try {
      if (
        database &&
        typeof database.healthCheck === 'function'
      ) {
        await database.healthCheck();
      } else if (
        database &&
        typeof database.getEventById === 'function'
      ) {
        await database.getEventById(1);
      }

      return res.status(200).json({
        status: 'ok',
        db: 'ok'
      });
    } catch {
      console.error('Health check database operation failed.');

      return res.status(503).json({
        status: 'error',
        db: 'down'
      });
    }
  });

  if (sessionMiddleware) {
    app.use(sessionMiddleware);
    app.use(loadAuthenticatedUser(database));

    const authService = new AuthService(database);

    app.locals.githubEnabled = Boolean(githubConfig);

    app.use(createAuthRouter(authService));

    app.use(
      createEventDraftRouter(new EventDraftService())
    );

    if (githubConfig) {
      app.use(
        createGitHubOAuthRouter(
          database,
          authService,
          githubConfig,
          githubFetch
        )
      );
    }
  } else if (user) {
    // Explicit user injection for isolated legacy tests.
    app.use((req, res, next) => {
      req.user = user;
      next();
    });
  }

  app.use(
    '/events',
    createEventRouter(
      new EventService(database),
      { csrfEnabled: Boolean(sessionMiddleware) }
    )
  );

  app.use((req, res) => {
    return res.status(404).json({
      error: 'Resource not found.'
    });
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }

    if (
      err instanceof SyntaxError ||
      err.type === 'entity.parse.failed'
    ) {
      return res.status(400).json({
        error: 'Invalid request body.'
      });
    }

    const candidateStatus = err.status || err.statusCode;

    const status =
      Number.isInteger(candidateStatus) &&
      candidateStatus >= 400 &&
      candidateStatus <= 599
        ? candidateStatus
        : 500;

    if (status >= 500) {
      console.error('Application operation failed.');
    }

    const message = status >= 500
      ? 'An internal server error occurred.'
      : status === 413
        ? 'Request body is too large.'
        : err.message || 'Invalid request.';

    return res.status(status).json({
      error: message
    });
  });

  return app;
}

if (process.argv[1] === import.meta.filename) {
  validateEnv();

  const production = process.env.NODE_ENV === 'production';

  const store = createPostgresSessionStore(pool);

  const sessionMiddleware = createSessionMiddleware({
    secret: process.env.SESSION_SECRET,
    store,
    secure: production
  });

  const app = createApp(db, null, {
    sessionMiddleware,
    trustProxy: production ? 1 : false,
    githubConfig: getGitHubConfig()
  });

  const port = process.env.PORT || 3000;

  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}
