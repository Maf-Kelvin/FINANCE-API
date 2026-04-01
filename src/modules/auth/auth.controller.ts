import { Request, Response, NextFunction } from 'express';
import * as authService from './auth.service';
import { registerSchema, loginSchema, refreshSchema } from './auth.schema';
import { sendSuccess } from '../../utils/response';
import { UnauthorizedError } from '../../utils/errors';

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const { body } = registerSchema.parse({ body: req.body });
    const user = await authService.register(body);
    sendSuccess(res, { user }, { statusCode: 201, message: 'Account created successfully' });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { body } = loginSchema.parse({ body: req.body });
    const result = await authService.login(body);
    sendSuccess(res, result, { message: 'Login successful' });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    const { body } = refreshSchema.parse({ body: req.body });
    const tokens = await authService.refresh(body);
    sendSuccess(res, tokens, { message: 'Tokens refreshed' });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const { body } = refreshSchema.parse({ body: req.body });
    await authService.logout(body.refreshToken);
    sendSuccess(res, null, { message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
}

export async function logoutAll(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    await authService.logoutAll(req.user.id);
    sendSuccess(res, null, { message: 'Logged out from all devices' });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new UnauthorizedError());
    sendSuccess(res, { user: req.user });
  } catch (err) {
    next(err);
  }
}
