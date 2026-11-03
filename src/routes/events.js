import express from 'express';
import { requireAuth } from '../middleware/auth.js';

export function createEventRouter(eventService) {
  const router = express.Router();

  router.post('/:id/register', requireAuth, async (req, res) => {
    try {
      const eventId = parseInt(req.params.id, 10);
      const userId = req.user.id;

      if (isNaN(eventId)) {
        return res.status(400).json({ error: 'Invalid event ID' });
      }

      const result = await eventService.registerForEvent(userId, eventId);
      return res.status(200).json(result);
    } catch (err) {
      const status = err.status || 500;
      return res.status(status).json({ error: err.message });
    }
  });

  return router;
}
