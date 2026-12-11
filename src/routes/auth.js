import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthError } from '../services/authService.js';
import { requireAuth } from '../middleware/auth.js';
import {
  getCsrfToken,
  requireCsrf
} from '../middleware/csrf.js';
import {
  SESSION_COOKIE_NAME
} from '../security/session.js';
import {
  renderAuthPage
} from '../views/authPage.js';

function wantsHtml(req) {
  return req.accepts(['json', 'html']) === 'html';
}

function renderPage(req, res, mode, options = {}, status = 200) {
  res.set('Cache-Control', 'no-store');

  return res.status(status).send(
    renderAuthPage(mode, {
      githubEnabled: Boolean(req.app.locals.githubEnabled),
      ...options,
      csrfToken: getCsrfToken(req)
    })
  );
}

function handleAuthError(err, req, res, next, mode) {
  if (!(err instanceof AuthError)) {
    return next(err);
  }

  res.set('Cache-Control', 'no-store');

  if (wantsHtml(req)) {
    return renderPage(
      req,
      res,
      mode,
      { message: err.message },
      err.status
    );
  }

  return res.status(err.status).json({
    error: err.message
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(err => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save(err => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy(err => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export function createAuthRouter(authService) {
  const router = express.Router();

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many authentication attempts. Try again later.'
    }
  });

  router.get('/register', (req, res) => {
    if (req.user) {
      return res.redirect('/account');
    }

    res.set('Cache-Control', 'no-store');

    if (!wantsHtml(req)) {
      return res.json({
        csrfToken: getCsrfToken(req)
      });
    }

    return renderPage(req, res, 'register');
  });

  router.post(
    '/register',
    authLimiter,
    requireCsrf,
    async (req, res, next) => {
      try {
        res.set('Cache-Control', 'no-store');

        const user = await authService.register(
          req.body || {}
        );

        if (wantsHtml(req)) {
          return res.redirect(303, '/login');
        }

        return res.status(201).json({ user });
      } catch (err) {
        return handleAuthError(
          err, req, res, next, 'register'
        );
      }
    }
  );

  router.get('/login', (req, res) => {
    if (req.user) {
      return res.redirect('/account');
    }

    res.set('Cache-Control', 'no-store');

    if (!wantsHtml(req)) {
      return res.json({
        csrfToken: getCsrfToken(req)
      });
    }

    return renderPage(req, res, 'login');
  });

  router.post(
    '/login',
    authLimiter,
    requireCsrf,
    async (req, res, next) => {
      try {
        res.set('Cache-Control', 'no-store');

        const user = await authService.login(
          req.body || {}
        );

        await regenerateSession(req);

        req.session.userId = user.id;

        const csrfToken = getCsrfToken(req);

        await saveSession(req);

        if (wantsHtml(req)) {
          return res.redirect(303, '/account');
        }

        return res.status(200).json({
          user,
          csrfToken
        });
      } catch (err) {
        return handleAuthError(
          err, req, res, next, 'login'
        );
      }
    }
  );

  router.get(
    '/account',
    requireAuth,
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      if (!wantsHtml(req)) {
        return res.json({
          user: req.user,
          csrfToken: getCsrfToken(req)
        });
      }

      return renderPage(
        req,
        res,
        'account',
        { user: req.user }
      );
    }
  );

  router.post(
    '/logout',
    requireAuth,
    requireCsrf,
    async (req, res, next) => {
      try {
        res.set('Cache-Control', 'no-store');

        await destroySession(req);

        res.clearCookie(SESSION_COOKIE_NAME, {
          path: '/'
        });

        if (wantsHtml(req)) {
          return res.redirect(303, '/login');
        }

        return res.status(200).json({
          message: 'Signed out successfully.'
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
