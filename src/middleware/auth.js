export function loadAuthenticatedUser(db) {
  return async (req, res, next) => {
    try {
      const userId = req.session?.userId;

      if (userId === undefined) {
        return next();
      }

      if (!Number.isSafeInteger(userId) || userId <= 0) {
        delete req.session.userId;
        return next();
      }

      const user = await db.findUserById(userId);

      if (!user) {
        delete req.session.userId;
        return next();
      }

      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireAuth(req, res, next) {
  if (req.user) {
    return next();
  }

  const acceptsHtml =
    req.headers.accept &&
    req.headers.accept.includes('text/html');

  if (acceptsHtml) {
    return res.redirect('/login');
  }

  return res.status(401).json({
    error: 'Unauthorized'
  });
}
