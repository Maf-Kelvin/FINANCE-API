import { redis } from '../../config/redis';
import { env } from '../../config/env';

// All dashboard cache keys — explicit, never wildcard
export const CACHE_KEYS = {
  SUMMARY:  'dashboard:summary',
  CATEGORY: 'dashboard:category',
  TRENDS:   'dashboard:trends',
  RECENT:   'dashboard:recent',
} as const;

type CacheKey = (typeof CACHE_KEYS)[keyof typeof CACHE_KEYS];

/**
 * Get a cached value. Returns null on miss or error.
 */
export async function getCache<T>(key: CacheKey): Promise<T | null> {
  try {
    const cached = await redis.get(key);
    if (!cached) return null;
    return JSON.parse(cached) as T;
  } catch (err) {
    console.error(`[Cache] GET error for key "${key}":`, err);
    return null;
  }
}

/**
 * Set a cache value with TTL.
 */
export async function setCache<T>(key: CacheKey, value: T): Promise<void> {
  try {
    await redis.setex(key, env.DASHBOARD_CACHE_TTL, JSON.stringify(value));
  } catch (err) {
    console.error(`[Cache] SET error for key "${key}":`, err);
  }
}

/**
 * Invalidate ALL dashboard cache keys explicitly.
 * Called after any record write, update, or delete.
 */
export async function invalidateDashboardCache(): Promise<void> {
  try {
    await Promise.all([
      redis.del(CACHE_KEYS.SUMMARY),
      redis.del(CACHE_KEYS.CATEGORY),
      redis.del(CACHE_KEYS.TRENDS),
      redis.del(CACHE_KEYS.RECENT),
    ]);
  } catch (err) {
    // Cache invalidation failure must not break the main operation
    console.error('[Cache] Invalidation error:', err);
  }
}
