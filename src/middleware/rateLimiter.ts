import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { sendError } from '../utils/response';

const skip = () => env.NODE_ENV === 'test';

export const globalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip,
  handler: (_req, res) => {
    sendError(res, 'Too many requests, please try again later', 429);
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip,
  handler: (_req, res) => {
    sendError(res, 'Too many auth attempts, please try again in 15 minutes', 429);
  },
});