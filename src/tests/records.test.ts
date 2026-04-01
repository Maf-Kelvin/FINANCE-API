import request from 'supertest';
import app from '../app';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ── Helpers ───────────────────────────────────────────────────────────────────

async function createUserAndLogin(role: 'VIEWER' | 'ANALYST' | 'ADMIN', emailPrefix = '') {
  const hash  = await bcrypt.hash('Password123!', 1);
  const email = `${emailPrefix || role.toLowerCase()}-${Date.now()}@records.test`;

  await prisma.user.create({
    data: { name: role, email, passwordHash: hash, role },
  });

  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });

  return {
    token:  res.body.data.accessToken as string,
    userId: res.body.data.user.id    as string,
    email,
  };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

const RECORD_PAYLOAD = {
  amount:   1500,
  type:     'INCOME',
  category: 'Salary',
  date:     '2024-03-15',
  notes:    'Monthly salary',
};

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(async () => {
  await prisma.refreshToken.deleteMany();
  await prisma.financialRecord.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.refreshToken.deleteMany();
  await prisma.financialRecord.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

// ── CREATE ────────────────────────────────────────────────────────────────────

describe('POST /api/records', () => {
  it('analyst creates a record — returns 201 with correct data', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const res = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send(RECORD_PAYLOAD);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.record.amount).toBe(1500);
    expect(res.body.data.record.type).toBe('INCOME');
    expect(res.body.data.record.category).toBe('Salary');
    // Decimal stored as number in response
    expect(typeof res.body.data.record.amount).toBe('number');
  });

  it('returns 400 for negative amount', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const res = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send({ ...RECORD_PAYLOAD, amount: -500 });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 for zero amount', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const res = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send({ ...RECORD_PAYLOAD, amount: 0 });

    expect(res.status).toBe(400);
  });

  it('returns 400 when type is missing', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const res = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send({ amount: 100, category: 'Salary', date: '2024-03-15' });

    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid date', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const res = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send({ ...RECORD_PAYLOAD, date: 'not-a-date' });

    expect(res.status).toBe(400);
  });

  it('viewer cannot create records — returns 403', async () => {
    const { token } = await createUserAndLogin('VIEWER');

    const res = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send(RECORD_PAYLOAD);

    expect(res.status).toBe(403);
  });
});

// ── READ ──────────────────────────────────────────────────────────────────────

describe('GET /api/records', () => {
  it('returns paginated records for analyst (own records only)', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    await request(app).post('/api/records').set(auth(token)).send(RECORD_PAYLOAD);
    await request(app).post('/api/records').set(auth(token)).send({ ...RECORD_PAYLOAD, amount: 200 });

    const res = await request(app).get('/api/records').set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta.total).toBe(2);
  });

  it('filters by type correctly', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    await request(app).post('/api/records').set(auth(token)).send({ ...RECORD_PAYLOAD, type: 'INCOME' });
    await request(app).post('/api/records').set(auth(token)).send({ ...RECORD_PAYLOAD, type: 'EXPENSE' });

    const res = await request(app)
      .get('/api/records?type=INCOME')
      .set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data.every((r: { type: string }) => r.type === 'INCOME')).toBe(true);
  });

  it('filters by category (case-insensitive)', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    await request(app).post('/api/records').set(auth(token)).send({ ...RECORD_PAYLOAD, category: 'Salary' });
    await request(app).post('/api/records').set(auth(token)).send({ ...RECORD_PAYLOAD, category: 'Rent' });

    const res = await request(app)
      .get('/api/records?category=salary')
      .set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data.every((r: { category: string }) =>
      r.category.toLowerCase().includes('salary'),
    )).toBe(true);
  });

  it('paginates correctly', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    // Create 5 records
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/records')
        .set(auth(token))
        .send({ ...RECORD_PAYLOAD, amount: 100 + i });
    }

    const res = await request(app)
      .get('/api/records?page=1&limit=2')
      .set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta.totalPages).toBe(3);
    expect(res.body.meta.total).toBe(5);
  });

  it('admin can see all users records', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'analyst');
    const admin   = await createUserAndLogin('ADMIN',   'admin');

    // Analyst creates a record
    await request(app).post('/api/records').set(auth(analyst.token)).send(RECORD_PAYLOAD);

    // Admin fetches all records — should see it
    const res = await request(app).get('/api/records').set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
  });
});

// ── SOFT DELETE EXCLUSION ─────────────────────────────────────────────────────

describe('Soft-deleted records are NOT returned', () => {
  it('deleted record does not appear in list', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'soft-analyst');
    const admin   = await createUserAndLogin('ADMIN',   'soft-admin');

    // Analyst creates a record
    const createRes = await request(app)
      .post('/api/records')
      .set(auth(analyst.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    // Admin deletes it (soft delete)
    await request(app)
      .delete(`/api/records/${recordId}`)
      .set(auth(admin.token));

    // Analyst lists — should not see deleted record
    const listRes = await request(app).get('/api/records').set(auth(analyst.token));
    expect(listRes.status).toBe(200);
    const ids = listRes.body.data.map((r: { id: string }) => r.id);
    expect(ids).not.toContain(recordId);
  });

  it('deleted record returns 404 on direct GET', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'soft-get-analyst');
    const admin   = await createUserAndLogin('ADMIN',   'soft-get-admin');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(analyst.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    await request(app)
      .delete(`/api/records/${recordId}`)
      .set(auth(admin.token));

    // Direct fetch should now 404
    const getRes = await request(app)
      .get(`/api/records/${recordId}`)
      .set(auth(analyst.token));

    expect(getRes.status).toBe(404);
  });

  it('soft-deleted record remains in DB with deletedAt set', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'soft-db-analyst');
    const admin   = await createUserAndLogin('ADMIN',   'soft-db-admin');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(analyst.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    await request(app)
      .delete(`/api/records/${recordId}`)
      .set(auth(admin.token));

    // Directly check DB — record still exists, deletedAt is set
    const dbRecord = await prisma.financialRecord.findUnique({ where: { id: recordId } });
    expect(dbRecord).not.toBeNull();
    expect(dbRecord!.deletedAt).not.toBeNull();
  });
});

// ── OWNERSHIP (ABAC) ──────────────────────────────────────────────────────────

describe('Record ownership (ABAC)', () => {
  it('analyst cannot update another analyst\'s record', async () => {
    const owner  = await createUserAndLogin('ANALYST', 'owner');
    const other  = await createUserAndLogin('ANALYST', 'other');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(owner.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    // Other analyst tries to update it
    const res = await request(app)
      .patch(`/api/records/${recordId}`)
      .set(auth(other.token))
      .send({ amount: 9999 });

    expect(res.status).toBe(403);
  });

  it('analyst cannot view another analyst\'s record directly', async () => {
    const owner = await createUserAndLogin('ANALYST', 'owner2');
    const other = await createUserAndLogin('ANALYST', 'other2');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(owner.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    const res = await request(app)
      .get(`/api/records/${recordId}`)
      .set(auth(other.token));

    expect(res.status).toBe(403);
  });

  it('admin can update any record regardless of owner', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'owner3');
    const admin   = await createUserAndLogin('ADMIN',   'admin3');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(analyst.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    const res = await request(app)
      .patch(`/api/records/${recordId}`)
      .set(auth(admin.token))
      .send({ amount: 8888 });

    expect(res.status).toBe(200);
    expect(res.body.data.record.amount).toBe(8888);
  });
});

// ── UPDATE ────────────────────────────────────────────────────────────────────

describe('PATCH /api/records/:id', () => {
  it('analyst updates their own record — amount and category change', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    const res = await request(app)
      .patch(`/api/records/${recordId}`)
      .set(auth(token))
      .send({ amount: 2000, category: 'Bonus' });

    expect(res.status).toBe(200);
    expect(res.body.data.record.amount).toBe(2000);
    expect(res.body.data.record.category).toBe('Bonus');
  });

  it('returns 400 when body is empty', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    const res = await request(app)
      .patch(`/api/records/${recordId}`)
      .set(auth(token))
      .send({});

    expect(res.status).toBe(400);
  });

  it('returns 404 for non-existent record', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const res = await request(app)
      .patch('/api/records/00000000-0000-0000-0000-000000000000')
      .set(auth(token))
      .send({ amount: 999 });

    expect(res.status).toBe(404);
  });
});

// ── DELETE ────────────────────────────────────────────────────────────────────

describe('DELETE /api/records/:id', () => {
  it('admin deletes a record — returns 200', async () => {
    const { token } = await createUserAndLogin('ADMIN');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    const res = await request(app)
      .delete(`/api/records/${recordId}`)
      .set(auth(token));

    expect(res.status).toBe(200);
  });

  it('analyst cannot delete records — returns 403', async () => {
    const analyst = await createUserAndLogin('ANALYST', 'del-analyst');
    const admin   = await createUserAndLogin('ADMIN',   'del-admin');

    const createRes = await request(app)
      .post('/api/records')
      .set(auth(admin.token))
      .send(RECORD_PAYLOAD);

    const recordId = createRes.body.data.record.id;

    const res = await request(app)
      .delete(`/api/records/${recordId}`)
      .set(auth(analyst.token));

    expect(res.status).toBe(403);
  });
});
