import { ZodError } from 'zod';
import { env } from '../config/env.js';

export const notFound = (req, res) => {
  res.status(404).json({ success: false, message: `No route found for ${req.method} ${req.originalUrl}` });
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (error, req, res, _next) => {
  let statusCode = error.statusCode || 500;
  let message = error.message || 'Something went wrong';
  let details = error.details || null;
  let code = error.code || 'INTERNAL_ERROR';

  if (error.name === 'CastError') {
    statusCode = 400;
    message = 'That identifier is not valid';
    code = 'INVALID_ID';
  }

  if (error instanceof ZodError || error.name === 'ZodError') {
    statusCode = 400;
    message = 'Some fields need attention';
    details = error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    code = 'VALIDATION_ERROR';
  }

  if (error.name === 'ValidationError') {
    statusCode = 422;
    message = 'Some fields need attention';
    details = Object.values(error.errors).map((entry) => ({ field: entry.path, message: entry.message }));
    code = 'VALIDATION_ERROR';
  }

  if (error.name === 'VersionError') {
    statusCode = 409;
    message = 'This record changed while you were working. Please review it and try again.';
    code = 'WRITE_CONFLICT';
  }

  if (error.code === 11000) {
    statusCode = 409;
    const field = Object.keys(error.keyValue || {})[0] || 'record';
    message = `That ${field.replaceAll('.', ' ')} is already in use`;
    details = [{ field, message }];
    code = 'DUPLICATE_KEY';
  }

  if (statusCode >= 500) {
    console.error('[api:error]', error);
    if (env.isProduction) {
      message = 'Something went wrong. Please try again.';
      details = null;
      code = 'INTERNAL_ERROR';
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
    code,
    ...(details ? { errors: Array.isArray(details) ? details : [details] } : {}),
    ...(env.nodeEnv === 'development' && statusCode >= 500 ? { stack: error.stack } : {}),
  });
};
