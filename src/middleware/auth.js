/**
 * Authentication middleware enforcing sign-in requirements.
 * Redirects visitors to /login for HTML requests or returns 401 for API requests.
 */

export function requireAuth(req, res, next) {
  const user = req.user || (req.session && req.session.user);
  if (user) {
    req.user = user;
    return next();
  }

  const acceptsHtml = req.headers.accept && req.headers.accept.includes('text/html');
  if (acceptsHtml) {
    return res.redirect('/login');
  }

  return res.status(401).json({ error: 'Unauthorized' });
}
