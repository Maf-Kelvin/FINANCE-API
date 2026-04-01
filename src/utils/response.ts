import { Response } from 'express';

interface SuccessPayload<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
  message?: string;
}

interface ErrorPayload {
  success: false;
  error: string;
  errors?: Record<string, string[]>;
}

/**
 * Send a successful JSON response.
 */
export function sendSuccess<T>(
  res: Response,
  data: T,
  options: { statusCode?: number; message?: string; meta?: Record<string, unknown> } = {},
): Response {
  const { statusCode = 200, message, meta } = options;
  const payload: SuccessPayload<T> = { success: true, data };
  if (message) payload.message = message;
  if (meta) payload.meta = meta;
  return res.status(statusCode).json(payload);
}

/**
 * Send an error JSON response.
 */
export function sendError(
  res: Response,
  message: string,
  statusCode = 500,
  errors?: Record<string, string[]>,
): Response {
  const payload: ErrorPayload = { success: false, error: message };
  if (errors) payload.errors = errors;
  return res.status(statusCode).json(payload);
}
