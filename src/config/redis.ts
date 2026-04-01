import Redis from 'ioredis';
import { env } from './env';

const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,  // queue commands during reconnect, never throw
  enableReadyCheck: true,
  lazyConnect: false,          // always auto-reconnect
});

redis.on('connect', () => {
  console.log('✅  Redis connected');
});

redis.on('error', (err: Error) => {
  console.error('❌  Redis error:', err.message);
});

redis.on('close', () => {
  console.warn('⚠️   Redis connection closed');
});

export const connectRedis = async () => {};  // no-op, kept for import compatibility

export { redis };