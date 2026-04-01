import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../../config/env';
import { ConflictError, UnauthorizedError } from '../../utils/errors';
import {
  saveRefreshToken,
  findRefreshToken,
  deleteRefreshToken,
  deleteAllUserTokens,
  purgeExpiredTokens,
} from './token.repository';
import type { RegisterInput, LoginInput, RefreshInput } from './auth.schema';

const prisma = new PrismaClient();

// ─── Token helpers ────────────────────────────────────────────────────────────

function generateAccessToken(userId: string, role: string): string {
  return jwt.sign({ sub: userId, role }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function generateRefreshToken(): string {
  // Cryptographically secure random token
  return crypto.randomBytes(64).toString('hex');
}

function refreshTokenExpiresAt(): Date {
  const ms = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN);
  return new Date(Date.now() + ms);
}

/** Parses simple duration strings like "7d", "15m", "1h" → milliseconds */
function parseDurationMs(duration: string): number {
  const match = duration.match(/^(\d+)([smhd])$/);
  if (!match) throw new Error(`Invalid duration format: ${duration}`);
  const value = parseInt(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return value * multipliers[unit];
}

// ─── Auth service ─────────────────────────────────────────────────────────────

export async function register(input: RegisterInput) {
  // 1. Check email uniqueness
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
  });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  // 2. Hash password
  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  // 3. Create user
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: (input.role as Role) ?? Role.VIEWER,
    },
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });

  return user;
}

export async function login(input: LoginInput) {
  // 1. Find user by email
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    // Generic message — don't reveal whether email exists
    throw new UnauthorizedError('Invalid email or password');
  }

  // 2. Check account is active
  if (user.status === 'INACTIVE') {
    throw new UnauthorizedError('Your account has been deactivated');
  }

  // 3. Verify password
  const passwordMatch = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordMatch) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // 4. Purge stale tokens opportunistically
  await purgeExpiredTokens();

  // 5. Issue tokens
  const accessToken = generateAccessToken(user.id, user.role);
  const rawRefreshToken = generateRefreshToken();
  await saveRefreshToken(user.id, rawRefreshToken, refreshTokenExpiresAt());

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

export async function refresh(input: RefreshInput) {
  // 1. Look up the hashed token in DB
  const stored = await findRefreshToken(input.refreshToken);
  if (!stored) {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  // 2. Check token expiry
  if (stored.expiresAt < new Date()) {
    await deleteRefreshToken(input.refreshToken);
    throw new UnauthorizedError('Refresh token has expired, please log in again');
  }

  // 3. Check user still active
  if (stored.user.status === 'INACTIVE') {
    await deleteAllUserTokens(stored.userId);
    throw new UnauthorizedError('Your account has been deactivated');
  }

  // 4. Rotate: delete old token, issue new pair
  await deleteRefreshToken(input.refreshToken);

  const accessToken = generateAccessToken(stored.user.id, stored.user.role);
  const rawRefreshToken = generateRefreshToken();
  await saveRefreshToken(stored.user.id, rawRefreshToken, refreshTokenExpiresAt());

  return {
    accessToken,
    refreshToken: rawRefreshToken,
  };
}

export async function logout(rawRefreshToken: string) {
  // Delete only this device's token
  await deleteRefreshToken(rawRefreshToken);
}

export async function logoutAll(userId: string) {
  // Delete all tokens → logs out every device
  await deleteAllUserTokens(userId);
}
