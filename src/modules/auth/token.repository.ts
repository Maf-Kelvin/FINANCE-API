import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';

const prisma = new PrismaClient();

/**
 * Hash a raw refresh token before storing.
 * We never store the raw token — only its SHA-256 hash.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Store a hashed refresh token for a user.
 */
export async function saveRefreshToken(
  userId: string,
  rawToken: string,
  expiresAt: Date,
): Promise<void> {
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(rawToken),
      expiresAt,
    },
  });
}

/**
 * Find a refresh token record by its raw value.
 * Returns null if not found or expired.
 */
export async function findRefreshToken(rawToken: string) {
  return prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: true },
  });
}

/**
 * Delete a single refresh token (on logout or rotation).
 */
export async function deleteRefreshToken(rawToken: string): Promise<void> {
  await prisma.refreshToken.deleteMany({
    where: { tokenHash: hashToken(rawToken) },
  });
}

/**
 * Delete ALL refresh tokens for a user (logout all devices).
 */
export async function deleteAllUserTokens(userId: string): Promise<void> {
  await prisma.refreshToken.deleteMany({ where: { userId } });
}

/**
 * Purge expired tokens (run periodically or on login).
 */
export async function purgeExpiredTokens(): Promise<void> {
  await prisma.refreshToken.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
}
