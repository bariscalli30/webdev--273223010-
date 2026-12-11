import express from 'express';
import { rateLimit } from 'express-rate-limit';

import {
  OAuthError,
  beginGitHubOAuth,
  consumeGitHubState,
  exchangeGitHubCode,
  fetchGitHubIdentity
} from '../security/githubOAuth.js';

import {
  getCsrfToken,
  requireCsrf
} from '../middleware/csrf.js';

import { AuthError } from '../services/authService.js';
import { renderAuthPage } from '../views/authPage.js';

const LINK_TTL_MS = 10 * 60 * 1000;

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save(err => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(err => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function finishLogin(req, res, user) {
  await regenerateSession(req);

  req.session.userId = user.id;
  getCsrfToken(req);

  await saveSession(req);

  return res.redirect(303, '/account');
}

function getPendingLink(req) {
  const pending = req.session?.pendingGitHubLink;

  if (
    !pending ||
    !Number.isFinite(pending.createdAt) ||
    Date.now() < pending.createdAt ||
    Date.now() - pending.createdAt > LINK_TTL_MS
  ) {
    delete req.session.pendingGitHubLink;

    throw new OAuthError(
      'Account linking expired. Please start again.'
    );
  }

  return pending.identity;
}

function renderLinkPage(req, res, message = '', status = 200) {
  return res.status(status).send(
    renderAuthPage('link', {
      csrfToken: getCsrfToken(req),
      message
    })
  );
}

export function createGitHubOAuthRouter(
  db,
  authService,
  config,
  fetchImpl = globalThis.fetch
) {
  const router = express.Router();

  const oauthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many authentication attempts.'
    }
  });

  router.use('/auth/github', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  router.post(
    '/auth/github/start',
    oauthLimiter,
    requireCsrf,
    async (req, res, next) => {
      try {
        if (req.user) {
          return res.redirect(303, '/account');
        }

        delete req.session.pendingGitHubLink;

        const authorizationUrl = beginGitHubOAuth(
          req.session,
          config
        );

        await saveSession(req);

        return res.redirect(303, authorizationUrl);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/auth/github/callback',
    async (req, res, next) => {
      try {
        if (req.user) {
          return res.redirect(303, '/account');
        }

        let verifier;
        const pendingState = req.session?.githubOAuth?.state;

        try {
          verifier = consumeGitHubState(
            req.session,
            req.query.state
          );
        } finally {
          if (typeof pendingState === 'string') {
            const claimed = await db.claimGitHubOAuthState(
              req.sessionID,
              pendingState
            );

            if (!claimed) {
              req.session = null;

              throw new OAuthError(
                'Invalid or expired GitHub sign-in request.'
              );
            }
          }
        }

        if (req.query.error) {
          throw new OAuthError(
            'GitHub authorization was cancelled.'
          );
        }

        const accessToken = await exchangeGitHubCode(
          config,
          req.query.code,
          verifier,
          fetchImpl
        );

        const identity = await fetchGitHubIdentity(
          accessToken,
          fetchImpl
        );

        const result = await db.resolveGitHubUser(
          identity
        );

        if (result.status === 'signed_in') {
          return await finishLogin(
            req, res, result.user
          );
        }

        if (result.status === 'link_required') {
          await regenerateSession(req);

          req.session.pendingGitHubLink = {
            identity,
            createdAt: Date.now()
          };

          getCsrfToken(req);

          await saveSession(req);

          return res.redirect(
            303,
            '/auth/github/link'
          );
        }

        throw new OAuthError(
          'GitHub account could not be linked.',
          409
        );
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/auth/github/link',
    (req, res, next) => {
      try {
        if (req.user) {
          return res.redirect(303, '/account');
        }

        getPendingLink(req);

        return renderLinkPage(req, res);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/auth/github/link',
    oauthLimiter,
    requireCsrf,
    async (req, res, next) => {
      try {
        if (req.user) {
          return res.redirect(303, '/account');
        }

        const identity = getPendingLink(req);

        const user = await authService.login(
          req.body || {}
        );

        if (user.email.toLowerCase() !== identity.email) {
          throw new AuthError(
            401,
            'Invalid email or password.'
          );
        }

        const result = await db.resolveGitHubUser(
          identity,
          user.id
        );

        if (result.status !== 'signed_in') {
          delete req.session.pendingGitHubLink;

          await saveSession(req);

          throw new OAuthError(
            'GitHub account could not be linked.',
            409
          );
        }

        return await finishLogin(
          req, res, result.user
        );
      } catch (err) {
        if (
          err instanceof AuthError &&
          req.session?.pendingGitHubLink
        ) {
          return renderLinkPage(
            req,
            res,
            err.message,
            err.status
          );
        }

        return next(err);
      }
    }
  );

  router.use('/auth/github', (err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }

    if (err instanceof OAuthError) {
      return res.status(err.status).json({
        error: err.message
      });
    }

    return next(err);
  });

  return router;
}
