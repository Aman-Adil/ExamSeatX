export class AppError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.name = 'AppError';
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // PostgreSQL common constraint codes
  if (err?.code === '23505') {
    return res.status(409).json({ error: 'Duplicate record violates a unique constraint.', detail: err.detail });
  }
  if (err?.code === '23503') {
    return res.status(400).json({ error: 'Referenced record does not exist.', detail: err.detail });
  }
  if (err?.code === '22P02') {
    return res.status(400).json({ error: 'Invalid input syntax (e.g., malformed UUID or value).' });
  }

  console.error('[error]', err);
  return res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error',
  });
}
