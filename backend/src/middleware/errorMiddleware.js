import multer from 'multer';
import env from '../config/env.js';

export class AppError extends Error {
  constructor(message, statusCode = 400, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: `File exceeds maximum allowed size of ${env.maxFileSizeMb} MB`,
      });
    }
    return res.status(400).json({ error: `File upload error: ${err.message}` });
  }

  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({
      error: 'Validation failed',
      details: errors,
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ error: `Invalid identifier format for ${err.path}` });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      error: 'Duplicate record detected',
      details: Object.keys(err.keyPattern || {}),
    });
  }

  const statusCode = err.statusCode || 500;
  const message =
    statusCode >= 500 && env.nodeEnv === 'production'
      ? 'Internal server error'
      : err.message || 'Unexpected server error';

  if (statusCode >= 500) {
    console.error('[Error]', err.message);
  }

  return res.status(statusCode).json({
    error: message,
    ...(err.details ? { details: err.details } : {}),
  });
}
