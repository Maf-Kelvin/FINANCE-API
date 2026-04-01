import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, ValidationError } from '../utils/errors';
import { sendError } from '../utils/response';
import { env } from '../config/env';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // ── Zod validation errors ───────────────────────────────────────────────
  if (err instanceof ZodError) {
    const fieldErrors = err.flatten().fieldErrors as Record<string, string[]>;
    sendError(res, 'Validation failed', 400, fieldErrors);
    return;
  }

  // ── Known application errors ────────────────────────────────────────────
  if (err instanceof ValidationError) {
    sendError(res, err.message, err.statusCode, err.errors);
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.message, err.statusCode);
    return;
  }

  // ── Unknown / programmer errors ─────────────────────────────────────────
  const message = err instanceof Error ? err.message : 'Internal server error';

  if (env.NODE_ENV !== 'production') {
    console.error('[UnhandledError]', err);
  }

  sendError(res, env.NODE_ENV === 'production' ? 'Internal server error' : message, 500);
}
