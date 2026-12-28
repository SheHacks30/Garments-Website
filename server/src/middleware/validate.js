import { AppError } from '../utils/app-error.js';

export const validateBody = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return next(
      new AppError(
        'Please review the highlighted information',
        422,
        result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
        'VALIDATION_ERROR',
      ),
    );
  }
  req.body = result.data;
  return next();
};

export const validateQuery = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    return next(
      new AppError(
        'Invalid filter values',
        422,
        result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
        'VALIDATION_ERROR',
      ),
    );
  }
  req.validatedQuery = result.data;
  return next();
};
