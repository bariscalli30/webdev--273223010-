import express from 'express';
import { createEventRouter } from './routes/events.js';
import { EventService } from './services/eventService.js';

export function createApp(db, user = null) {
  const app = express();

  // JSON body parser with malformed JSON error handling (returns 400)
  app.use((req, res, next) => {
    express.json()(req, res, (err) => {
      if (err) {
        console.error(err);
        return res.status(400).json({ error: 'Invalid request body.' });
      }
      next();
    });
  });

  if (user) {
    app.use((req, res, next) => {
      req.user = user;
      next();
    });
  }

  // Redirect root path to /events
  app.get('/', (req, res) => {
    return res.redirect('/events');
  });

  // GET /health endpoint
  app.get('/health', async (req, res) => {
    try {
      if (db && typeof db.healthCheck === 'function') {
        await db.healthCheck();
      } else if (db && typeof db.getEventById === 'function') {
        await db.getEventById(1);
      }
      return res.status(200).json({ status: 'ok', db: 'ok' });
    } catch (err) {
      console.error('Health check database error:', err);
      return res.status(503).json({ status: 'error', db: 'down' });
    }
  });

  // Events routes
  app.use('/events', createEventRouter(new EventService(db)));

  // Unknown path handler (404)
  app.use((req, res) => {
    return res.status(404).json({ error: 'Resource not found.' });
  });

  // Central error handler
  app.use((err, req, res, next) => {
    console.error(err);
    const status = err.status || (err instanceof SyntaxError || err.type === 'entity.parse.failed' ? 400 : 500);
    const message = status >= 500 ? 'An internal server error occurred.' : (err.message || 'Invalid request.');
    return res.status(status).json({ error: message });
  });

  return app;
}

import { validateEnv } from './config.js';
import { db } from './db.js';

if (process.argv[1] === import.meta.filename) {
  validateEnv();
  const app = createApp(db);
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}