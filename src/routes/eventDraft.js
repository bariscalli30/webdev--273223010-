import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import {
  getCsrfToken,
  requireCsrf
} from '../middleware/csrf.js';

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function renderPage(req, res, {
  input = {},
  result = null,
  error = '',
  status = 200
} = {}) {
  res.set('Cache-Control', 'no-store');

  const csrf = escapeHtml(getCsrfToken(req));

  res.status(status).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport"
        content="width=device-width, initial-scale=1">
  <title>AI Event Draft | Club Events</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, sans-serif;
      background: #eef2f7;
      color: #172033;
      padding: 24px 16px;
      line-height: 1.5;
    }
    main {
      max-width: 720px;
      margin: auto;
      background: white;
      padding: 24px;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
    }
    h1 { margin-top: 16px; }
    label {
      display: block;
      font-weight: bold;
      margin-top: 16px;
    }
    input:not([type="checkbox"]), textarea {
      width: 100%;
      min-height: 44px;
      padding: 12px;
      border: 1px solid #64748b;
      border-radius: 6px;
      font: inherit;
    }
    textarea { min-height: 110px; }
    button {
      width: 100%;
      min-height: 44px;
      margin-top: 20px;
      border: 0;
      border-radius: 6px;
      background: #1d4ed8;
      color: white;
      font: inherit;
      font-weight: bold;
      cursor: pointer;
    }
    button:disabled { background: #475569; }
    a { color: #1d4ed8; }
    :focus-visible {
      outline: 3px solid #2563eb;
      outline-offset: 3px;
    }
    .result {
      margin-top: 24px;
      padding: 18px;
      border: 1px solid #94a3b8;
      border-radius: 8px;
      overflow-wrap: anywhere;
    }
    .error { color: #991b1b; }
    .notice { color: #854d0e; }
    .consent {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 44px;
      font-weight: normal;
    }
  </style>
</head>
<body>
<main>
  <nav>
    <a href="/events">Events</a> |
    <a href="/account">My account</a>
  </nav>

  <h1>AI Event Draft</h1>
  <p>Generate a suggested description and tags for a club event.</p>

  ${error ? `<p class="error" role="alert">
    ${escapeHtml(error)}</p>` : ''}

  <form method="post" action="/event-draft" id="draft-form">

    <input type="hidden" name="_csrf" value="${csrf}">

    <label for="title">Event title</label>
    <input id="title" name="title" required maxlength="120"
           value="${escapeHtml(input.title)}">

    <label for="club">Club name</label>
    <input id="club" name="club" required maxlength="120"
           value="${escapeHtml(input.club)}">

    <label for="notes">Organizer notes</label>
    <textarea id="notes" name="notes"
              maxlength="500">${escapeHtml(input.notes)}</textarea>

    <p>Do not enter passwords, personal details or confidential information.</p>

    <label class="consent">
      <input type="checkbox" name="consent" value="yes" required>
      I agree to send these event details to Gemini.
    </label>

    <button id="generate-button" type="submit">
      Generate description
    </button>

    <p id="loading" role="status" aria-live="polite"></p>
  </form>

  ${result ? `
    <section class="result" aria-live="polite">
      <h2>Suggested description</h2>

      <p class="notice">${
        result.source === 'model'
          ? 'AI suggestion — review before using.'
          : 'AI unavailable — template used.'
      }</p>

      <p>${escapeHtml(result.description)}</p>

      <h3>Suggested tags</h3>

      <ul>${result.tags.map(tag =>
        '<li>' + escapeHtml(tag) + '</li>'
      ).join('')}</ul>

      <p>This suggestion has not been published.</p>
    </section>
  ` : ''}

</main>
<script>
  document.getElementById('draft-form')
    .addEventListener('submit', function () {
      document.getElementById('generate-button').disabled = true;
      document.getElementById('loading').textContent =
        'Generating suggestion...';
    });
</script>
</body>
</html>`);
}

export function createEventDraftRouter(service) {
  const router = express.Router();

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false
  });

  router.get('/event-draft', requireAuth, (req, res) => {
    return renderPage(req, res);
  });

  router.post(
    '/event-draft',
    requireAuth,
    limiter,
    requireCsrf,
    async (req, res, next) => {
      try {
        const { title, club, notes = '', consent } = req.body || {};

        if (
          typeof title !== 'string' ||
          !title.trim() ||
          title.length > 120 ||
          typeof club !== 'string' ||
          !club.trim() ||
          club.length > 120 ||
          typeof notes !== 'string' ||
          notes.length > 500 ||
          consent !== 'yes'
        ) {
          return renderPage(req, res, {
            error: 'Enter valid event details and confirm consent.',
            status: 400
          });
        }

        const input = {
          title: title.trim(),
          club: club.trim(),
          notes: notes.trim()
        };

        const result = await service.draftEvent(input);

        return renderPage(req, res, { input, result });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
