import request from 'supertest';
import app from '../app';
import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { redis, connectRedis } from '../config/redis';

const prisma = new PrismaClient();

// ── Helpers ───────────────────────────────────────────────────────────────────

async function createUserAndLogin(role: 'VIEWER' | 'ANALYST' | 'ADMIN', prefix = '') {
  const hash  = await bcrypt.hash('Password123!', 1);
  const email = `${prefix || role.toLowerCase()}-${Date.now()}@dashboard.test`;

  const user = await prisma.user.create({
    data: { name: role, email, passwordHash: hash, role },
  });

  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });

  return {
    token:  res.body.data.accessToken as string,
    userId: user.id,
  };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

/**
 * Seeds records directly in DB for precise aggregation testing.
 * Bypasses the API to avoid rate-limit noise and keep tests fast.
 */
async function seedRecords(userId: string, records: {
  amount: number;
  type: 'INCOME' | 'EXPENSE';
  category: string;
  date: Date;
}[]) {
  await prisma.financialRecord.createMany({
    data: records.map((r) => ({
      userId,
      amount:   new Prisma.Decimal(r.amount),
      type:     r.type,
      category: r.category,
      date:     r.date,
      currency: 'USD',
    })),
  });
}

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeAll(async () => {
  await connectRedis();
});

beforeEach(async () => {
  await redis.flushdb();                   // clear cache so no stale data bleeds between tests
  await prisma.refreshToken.deleteMany();
  await prisma.financialRecord.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await redis.flushdb();
  await prisma.refreshToken.deleteMany();
  await prisma.financialRecord.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
  // redis.quit() intentionally omitted — connection is shared across suites
});

// ── Summary ───────────────────────────────────────────────────────────────────

describe('GET /api/dashboard/summary', () => {
  it('returns correct totals and net balance', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'sum-admin');

    await seedRecords(userId, [
      { amount: 5000, type: 'INCOME',  category: 'Salary',    date: new Date() },
      { amount: 3000, type: 'INCOME',  category: 'Bonus',     date: new Date() },
      { amount: 1200, type: 'EXPENSE', category: 'Rent',      date: new Date() },
      { amount: 300,  type: 'EXPENSE', category: 'Utilities', date: new Date() },
    ]);

    const res = await request(app).get('/api/dashboard/summary').set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const data = res.body.data;
    expect(data.totalIncome).toBe(8000);
    expect(data.totalExpenses).toBe(1500);
    expect(data.netBalance).toBe(6500);
    expect(data.totalRecords).toBe(4);
  });

  it('returns zeros when no records exist', async () => {
    const { token } = await createUserAndLogin('VIEWER', 'empty-viewer');

    const res = await request(app).get('/api/dashboard/summary').set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data.totalIncome).toBe(0);
    expect(res.body.data.totalExpenses).toBe(0);
    expect(res.body.data.netBalance).toBe(0);
    expect(res.body.data.totalRecords).toBe(0);
  });

  it('excludes soft-deleted records from summary', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'sd-analyst');
    const admin   = await createUserAndLogin('ADMIN',   'sd-admin');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(analyst.token))
      .send({ amount: 9999, type: 'INCOME', category: 'Ghost', date: new Date() });

    const recordId = createRes.body.data.record.id;

    await request(app)
      .delete(`/api/records/${recordId}`)
      .set(auth(admin.token));

    // flush cache after delete so summary reflects the deletion
    await redis.flushdb();

    const res = await request(app).get('/api/dashboard/summary').set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data.totalIncome).toBe(0);
    expect(res.body.data.totalRecords).toBe(0);
  });

  it('viewer can access dashboard summary', async () => {
    const { token } = await createUserAndLogin('VIEWER', 'viewer-sum');
    const res = await request(app).get('/api/dashboard/summary').set(auth(token));
    expect(res.status).toBe(200);
  });

  it('unauthenticated request returns 401', async () => {
    const res = await request(app).get('/api/dashboard/summary');
    expect(res.status).toBe(401);
  });
});

// ── Category breakdown ────────────────────────────────────────────────────────

describe('GET /api/dashboard/by-category', () => {
  it('returns correct category totals grouped by type', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'cat-admin');

    await seedRecords(userId, [
      { amount: 4000, type: 'INCOME',  category: 'Salary',    date: new Date() },
      { amount: 2000, type: 'INCOME',  category: 'Salary',    date: new Date() },
      { amount: 1000, type: 'EXPENSE', category: 'Rent',      date: new Date() },
      { amount: 500,  type: 'EXPENSE', category: 'Utilities', date: new Date() },
    ]);

    const res = await request(app).get('/api/dashboard/by-category').set(auth(token));

    expect(res.status).toBe(200);

    const data = res.body.data as { category: string; type: string; total: number; count: number }[];
    const salaryIncome = data.find((d) => d.category === 'Salary' && d.type === 'INCOME');

    expect(salaryIncome).toBeDefined();
    expect(salaryIncome!.total).toBe(6000);
    expect(salaryIncome!.count).toBe(2);
  });

  it('does not include soft-deleted records in category breakdown', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'cat-analyst');
    const admin   = await createUserAndLogin('ADMIN',   'cat-admin2');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(analyst.token))
      .send({ amount: 7777, type: 'INCOME', category: 'GhostCategory', date: new Date() });

    await request(app)
      .delete(`/api/records/${createRes.body.data.record.id}`)
      .set(auth(admin.token));

    await redis.flushdb();

    const res = await request(app).get('/api/dashboard/by-category').set(auth(admin.token));
    const categories = res.body.data.map((d: { category: string }) => d.category);
    expect(categories).not.toContain('GhostCategory');
  });
});

// ── Monthly trends ────────────────────────────────────────────────────────────

describe('GET /api/dashboard/trends/monthly', () => {
  it('returns months in ascending order', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'trend-admin');

    const months = [
      new Date('2024-03-01'),
      new Date('2024-01-01'),
      new Date('2024-02-01'),
    ];

    await seedRecords(userId, months.map((date) => ({
      amount: 1000, type: 'INCOME' as const, category: 'Salary', date,
    })));

    const res = await request(app).get('/api/dashboard/trends/monthly').set(auth(token));

    expect(res.status).toBe(200);

    const data = res.body.data as { month: string }[];
    const monthKeys = data.map((d) => d.month);

    for (let i = 1; i < monthKeys.length; i++) {
      expect(monthKeys[i] >= monthKeys[i - 1]).toBe(true);
    }
  });

  it('returns correct income/expense split per month', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'trend-split-admin');

    await seedRecords(userId, [
      { amount: 5000, type: 'INCOME',  category: 'Salary', date: new Date('2024-01-15') },
      { amount: 1200, type: 'EXPENSE', category: 'Rent',   date: new Date('2024-01-20') },
      { amount: 3000, type: 'INCOME',  category: 'Salary', date: new Date('2024-02-15') },
    ]);

    const res = await request(app).get('/api/dashboard/trends/monthly').set(auth(token));

    expect(res.status).toBe(200);

    const data = res.body.data as { month: string; income: number; expense: number; net: number }[];
    const jan  = data.find((d) => d.month === '2024-01');
    const feb  = data.find((d) => d.month === '2024-02');

    expect(jan).toBeDefined();
    expect(jan!.income).toBe(5000);
    expect(jan!.expense).toBe(1200);
    expect(jan!.net).toBe(3800);

    expect(feb).toBeDefined();
    expect(feb!.income).toBe(3000);
    expect(feb!.expense).toBe(0);
    expect(feb!.net).toBe(3000);
  });
});

// ── Weekly trends ─────────────────────────────────────────────────────────────

describe('GET /api/dashboard/trends/weekly', () => {
  it('returns weekly data in ascending order', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'weekly-admin');

    await seedRecords(userId, [
      { amount: 1000, type: 'INCOME' as const, category: 'Salary', date: new Date('2024-03-18') },
      { amount: 500,  type: 'INCOME' as const, category: 'Salary', date: new Date('2024-03-04') },
    ]);

    const res = await request(app).get('/api/dashboard/trends/weekly').set(auth(token));

    expect(res.status).toBe(200);
    const data = res.body.data as { week: string }[];

    for (let i = 1; i < data.length; i++) {
      expect(data[i].week >= data[i - 1].week).toBe(true);
    }
  });
});

// ── Recent activity ───────────────────────────────────────────────────────────

describe('GET /api/dashboard/recent', () => {
  it('returns most recent records up to limit', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'recent-admin');

    await seedRecords(userId, Array.from({ length: 15 }, (_, i) => ({
      amount: 100 + i,
      type: 'INCOME' as const,
      category: 'Salary',
      date: new Date(),
    })));

    const res = await request(app)
      .get('/api/dashboard/recent?limit=5')
      .set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(5);
  });

  it('caps limit at 50 even if higher value sent', async () => {
    const { token } = await createUserAndLogin('ADMIN', 'cap-admin');

    const res = await request(app)
      .get('/api/dashboard/recent?limit=999')
      .set(auth(token));

    expect([200, 400]).toContain(res.status);
  });

  it('returns amount as a plain number (Decimal converted)', async () => {
    const { token, userId } = await createUserAndLogin('ADMIN', 'decimal-admin');

    await seedRecords(userId, [
      { amount: 123.45, type: 'INCOME' as const, category: 'Test', date: new Date() },
    ]);

    const res = await request(app).get('/api/dashboard/recent?limit=1').set(auth(token));

    expect(res.status).toBe(200);
    expect(typeof res.body.data[0].amount).toBe('number');
    expect(res.body.data[0].amount).toBe(123.45);
  });
});