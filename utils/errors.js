class AppError extends Error {
  constructor(errorCode, message, statusCode = 500, details = null) {
    super(message);
    this.name = 'AppError';
    this.errorCode = errorCode;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function createError(errorCode, message, statusCode = 500, details = null) {
  return new AppError(errorCode, message, statusCode, details);
}

module.exports = { AppError, createError };
