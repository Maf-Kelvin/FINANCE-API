import app from './app';
import { env } from './config/env';
import { redis } from './config/redis';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const server = app.listen(env.PORT, () => {
  console.log(`\n🚀  Finance API running`);
  console.log(`   ├─ Mode:  ${env.NODE_ENV}`);
  console.log(`   ├─ Port:  ${env.PORT}`);
  console.log(`   └─ Docs:  http://localhost:${env.PORT}/docs\n`);
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────
async function shutdown(signal: string) {
  console.log(`\n⚠️   ${signal} received — shutting down gracefully...`);

  server.close(async () => {
    await prisma.$disconnect();
    await redis.quit();
    console.log('✅  Server closed');
    process.exit(0);
  });

  setTimeout(() => {
    console.error('❌  Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
}

// Never register shutdown handlers in test — supertest manages the server
// lifecycle and these handlers will kill the shared Redis connection mid-run
if (env.NODE_ENV !== 'test') {
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    console.error('❌  Unhandled rejection:', reason);
    shutdown('unhandledRejection');
  });
}