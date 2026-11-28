
import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { renderEventsPage } from '../views/eventsPage.js';

export function createEventRouter(eventService) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string'
        ? req.query.q
        : '';

      const events = await eventService.findEvents(query);

      if (req.accepts('html')) {
        return res.status(200).send(
          renderEventsPage(events, query)
        );
      }

      return res.status(200).json(events);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/register', requireAuth, async (req, res, next) => {
    try {
      const eventId = parseInt(req.params.id, 10);
      const userId = req.user.id;

      if (isNaN(eventId)) {
        return res.status(400).json({
          error: 'Invalid event ID'
        });
      }

      const result = await eventService.registerForEvent(
        userId,
        eventId
      );

      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
