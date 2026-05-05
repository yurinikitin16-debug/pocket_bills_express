const jwt = require('jsonwebtoken');
const authService = require('../services/auth.service');
const { createError } = require('../utils/errors');

async function auth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : null;

    if (!token) {
      throw createError('UNAUTHORIZED', 'Authorization token is required', 401);
    }

    if (!process.env.JWT_SECRET) {
      throw createError('SERVER_UNAVAILABLE', 'JWT secret is not configured', 500);
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await authService.findUserById(payload.sub);

    if (!user) {
      throw createError('UNAUTHORIZED', 'User not found', 401);
    }

    if (!user.enabled) {
      throw createError('FORBIDDEN', 'User is disabled', 403);
    }

    req.user = authService.mapUserProfile(user);
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return next(createError('UNAUTHORIZED', 'Invalid or expired token', 401));
    }

    return next(error);
  }
}

module.exports = auth;
