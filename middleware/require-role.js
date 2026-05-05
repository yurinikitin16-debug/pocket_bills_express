const { createError } = require('../utils/errors');

function requireRole(role) {
  return function roleMiddleware(req, res, next) {
    if (!req.user) {
      return next(createError('UNAUTHORIZED', 'Authentication is required', 401));
    }

    if (req.user.role !== role) {
      return next(createError('FORBIDDEN', 'Access denied', 403));
    }

    return next();
  };
}

module.exports = requireRole;
