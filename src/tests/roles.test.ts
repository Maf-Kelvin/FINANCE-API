import request from 'supertest';
import app from '../app';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ── Helpers ───────────────────────────────────────────────────────────────────

async function createUserAndLogin(role: 'VIEWER' | 'ANALYST' | 'ADMIN', suffix = '') {
  const hash = await bcrypt.hash('Password123!', 1);
  const email = `${role.toLowerCase()}${suffix}-${Date.now()}@roles.test`;

  await prisma.user.create({
    data: { name: role, email, passwordHash: hash, role },
  });

  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });

  return { token: res.body.data.accessToken as string, email };
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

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

// ── VIEWER restrictions ───────────────────────────────────────────────────────

describe('VIEWER role restrictions', () => {
  it('can read records (GET /api/records)', async () => {
    const { token } = await createUserAndLogin('VIEWER');
    const res = await request(app).get('/api/records').set(authHeader(token));
    expect(res.status).toBe(200);
  });

  it('cannot create records (POST /api/records)', async () => {
    const { token } = await createUserAndLogin('VIEWER');
    const res = await request(app)
      .post('/api/records')
      .set(authHeader(token))
      .send({ amount: 100, type: 'INCOME', category: 'Salary', date: new Date() });
    expect(res.status).toBe(403);
  });

  it('cannot update records (PATCH /api/records/:id)', async () => {
    const { token } = await createUserAndLogin('VIEWER');
    const res = await request(app)
      .patch('/api/records/00000000-0000-0000-0000-000000000000')
      .set(authHeader(token))
      .send({ amount: 200 });
    expect(res.status).toBe(403);
  });

  it('cannot delete records (DELETE /api/records/:id)', async () => {
    const { token } = await createUserAndLogin('VIEWER');
    const res = await request(app)
      .delete('/api/records/00000000-0000-0000-0000-000000000000')
      .set(authHeader(token));
    expect(res.status).toBe(403);
  });

  it('cannot access user management (GET /api/users)', async () => {
    const { token } = await createUserAndLogin('VIEWER');
    const res = await request(app).get('/api/users').set(authHeader(token));
    expect(res.status).toBe(403);
  });

  it('can access dashboard summary', async () => {
    const { token } = await createUserAndLogin('VIEWER');
    const res = await request(app).get('/api/dashboard/summary').set(authHeader(token));
    expect(res.status).toBe(200);
  });
});

// ── ANALYST restrictions ──────────────────────────────────────────────────────

describe('ANALYST role restrictions', () => {
  it('can create records', async () => {
    const { token } = await createUserAndLogin('ANALYST');
    const res = await request(app)
      .post('/api/records')
      .set(authHeader(token))
      .send({ amount: 500, type: 'INCOME', category: 'Freelance', date: new Date() });
    expect(res.status).toBe(201);
  });

  it('cannot delete records', async () => {
    const { token } = await createUserAndLogin('ANALYST');
    const res = await request(app)
      .delete('/api/records/00000000-0000-0000-0000-000000000000')
      .set(authHeader(token));
    expect(res.status).toBe(403);
  });

  it('cannot manage users (GET /api/users)', async () => {
    const { token } = await createUserAndLogin('ANALYST');
    const res = await request(app).get('/api/users').set(authHeader(token));
    expect(res.status).toBe(403);
  });

  it('can read and write records', async () => {
    const { token } = await createUserAndLogin('ANALYST');

    const createRes = await request(app)
      .post('/api/records')
      .set(authHeader(token))
      .send({ amount: 1000, type: 'EXPENSE', category: 'Rent', date: new Date() });

    expect(createRes.status).toBe(201);
    const recordId = createRes.body.data.record.id;

    const updateRes = await request(app)
      .patch(`/api/records/${recordId}`)
      .set(authHeader(token))
      .send({ amount: 1200 });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.record.amount).toBe(1200);
  });
});

// ── ADMIN full access ─────────────────────────────────────────────────────────

describe('ADMIN role — full access', () => {
  it('can manage users', async () => {
    const { token } = await createUserAndLogin('ADMIN');
    const res = await request(app).get('/api/users').set(authHeader(token));
    expect(res.status).toBe(200);
  });

  it('can delete records', async () => {
    const { token } = await createUserAndLogin('ADMIN');

    const createRes = await request(app)
      .post('/api/records')
      .set(authHeader(token))
      .send({ amount: 999, type: 'INCOME', category: 'Bonus', date: new Date() });

    const recordId = createRes.body.data.record.id;

    const deleteRes = await request(app)
      .delete(`/api/records/${recordId}`)
      .set(authHeader(token));

    expect(deleteRes.status).toBe(200);
  });

  it('cannot deactivate their own account', async () => {
    const { token } = await createUserAndLogin('ADMIN');

    // Get own user ID
    const meRes = await request(app).get('/api/auth/me').set(authHeader(token));
    const myId = meRes.body.data.user.id;

    const res = await request(app)
      .patch(`/api/users/${myId}/status`)
      .set(authHeader(token))
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(403);
  });

  it('cannot change their own role', async () => {
    const { token } = await createUserAndLogin('ADMIN');

    const meRes = await request(app).get('/api/auth/me').set(authHeader(token));
    const myId = meRes.body.data.user.id;

    const res = await request(app)
      .patch(`/api/users/${myId}/role`)
      .set(authHeader(token))
      .send({ role: 'VIEWER' });

    expect(res.status).toBe(403);
  });
});

// ── Unauthenticated access ────────────────────────────────────────────────────

describe('Unauthenticated access', () => {
  it('rejects requests without Authorization header', async () => {
    const res = await request(app).get('/api/records');
    expect(res.status).toBe(401);
  });

  it('rejects requests with a malformed token', async () => {
    const res = await request(app)
      .get('/api/records')
      .set('Authorization', 'Bearer not.a.real.token');
    expect(res.status).toBe(401);
  });
});
