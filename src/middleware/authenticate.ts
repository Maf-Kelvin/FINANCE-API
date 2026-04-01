import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';
import { UnauthorizedError } from '../utils/errors';

const prisma = new PrismaClient();

export interface AuthPayload {
  sub: string;   // user ID
  role: string;
  iat: number;
  exp: number;
}

// Extend Express Request to carry the authenticated user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: string;
        email: string;
        name: string;
      };
    }
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // 1. Extract token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or malformed authorization header');
    }

    const token = authHeader.slice(7);

    // 2. Verify JWT signature and expiry
    let payload: AuthPayload;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired access token');
    }

    // 3. Fetch user from DB (ensures token still valid after role/status changes)
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, role: true, status: true },
    });

    if (!user) {
      throw new UnauthorizedError('User no longer exists');
    }

    // 4. Block inactive users — even with a valid JWT
    if (user.status === 'INACTIVE') {
      throw new UnauthorizedError('Your account has been deactivated');
    }

    // 5. Attach user to request for downstream use
    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    next();
  } catch (err) {
    next(err);
  }
}
