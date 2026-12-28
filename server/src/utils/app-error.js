export class AppError extends Error {
  constructor(message, statusCode = 400, details = null, code = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.code = code;
    this.isOperational = true;
  }
}

export const badRequest = (message = 'Invalid request', details = null) =>
  new AppError(message, 400, details, 'BAD_REQUEST');
export const unauthorized = (message = 'Sign in to continue') =>
  new AppError(message, 401, null, 'UNAUTHORIZED');
export const forbidden = (message = 'You do not have access to this action') =>
  new AppError(message, 403, null, 'FORBIDDEN');
export const notFound = (message = 'Record not found') =>
  new AppError(message, 404, null, 'NOT_FOUND');
export const conflict = (message = 'This action conflicts with existing data', details = null) =>
  new AppError(message, 409, details, 'CONFLICT');
