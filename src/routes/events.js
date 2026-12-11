import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { renderEventsPage } from '../views/eventsPage.js';

export function createEventRouter(
  eventService,
  { csrfEnabled = false } = {}
) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string'
        ? req.query.q
        : '';

      const events = await eventService.findEvents(query);

      if (req.accepts('html')) {
        let html = renderEventsPage(events, query);

        const navigation = req.user
          ? '<a href="/account">My account</a>'
          : '<a href="/login">Sign in</a> | <a href="/register">Create account</a>';

        const nav = `
          <nav aria-label="Account navigation"
            style="padding:16px;text-align:right;background:#ffffff">
            ${navigation}
          </nav>
        `;

        if (html.includes('</header>')) {
          html = html.replace('</header>', '</header>' + nav);
        } else {
          html = html.replace('<body>', '<body>' + nav);
        }

        res.set('Cache-Control', 'no-store');

        return res.status(200).send(html);
      }

      return res.status(200).json(events);
    } catch (err) {
      return next(err);
    }
  });

  const registrationMiddleware = csrfEnabled
    ? [requireAuth, requireCsrf]
    : [requireAuth];

  router.post(
    '/:id/register',
    ...registrationMiddleware,
    async (req, res, next) => {
      try {
        const eventId = Number(req.params.id);
        const userId = req.user.id;

        if (!Number.isSafeInteger(eventId) || eventId <= 0) {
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
    }
  );

  return router;
}
