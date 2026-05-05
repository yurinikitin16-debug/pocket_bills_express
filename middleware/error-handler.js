const { AppError } = require('../utils/errors');

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    const response = {
      errorCode: err.errorCode,
      message: err.message
    };

    if (err.details) {
      response.details = err.details;
    }

    return res.status(err.statusCode).json(response);
  }

  return res.status(500).json({
    errorCode: 'SERVER_UNAVAILABLE',
    message: 'Server unavailable'
  });
}

module.exports = errorHandler;
