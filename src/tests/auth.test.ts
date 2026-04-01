import request from 'supertest';
import app from '../app';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ── Test helpers ──────────────────────────────────────────────────────────────

async function createTestUser(overrides: Partial<{
  email: string; role: string; status: string;
}> = {}) {
  const hash = await bcrypt.hash('Password123!', 1); // fast for tests
  return prisma.user.create({
    data: {
      name: 'Test User',
      email: overrides.email ?? `test-${Date.now()}@test.com`,
      passwordHash: hash,
      role:   (overrides.role   as any) ?? 'VIEWER',
      status: (overrides.status as any) ?? 'ACTIVE',
    },
  });
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(async () => {
  await prisma.refreshToken.deleteMany();
  await prisma.financialRecord.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

// ── Register ──────────────────────────────────────────────────────────────────

describe('POST /api/auth/register', () => {
  it('registers a new user successfully', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Jane Doe',
      email: 'jane@test.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('jane@test.com');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns 409 for duplicate email', async () => {
    await createTestUser({ email: 'dupe@test.com' });
    const res = await request(app).post('/api/auth/register').send({
      name: 'Duplicate',
      email: 'dupe@test.com',
      password: 'Password123!',
    });
    expect(res.status).toBe(409);
  });

  it('returns 400 for weak password', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Weak Pass',
      email: 'weak@test.com',
      password: 'weak',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 for invalid email', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Bad Email',
      email: 'not-an-email',
      password: 'Password123!',
    });
    expect(res.status).toBe(400);
  });
});

// ── Login ─────────────────────────────────────────────────────────────────────

describe('POST /api/auth/login', () => {
  it('logs in with correct credentials and returns token pair', async () => {
    await createTestUser({ email: 'login@test.com' });

    const res = await request(app).post('/api/auth/login').send({
      email: 'login@test.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('accessToken');
    expect(res.body.data).toHaveProperty('refreshToken');
    expect(res.body.data.user.email).toBe('login@test.com');
  });

  it('returns 401 for wrong password', async () => {
    await createTestUser({ email: 'wrongpass@test.com' });

    const res = await request(app).post('/api/auth/login').send({
      email: 'wrongpass@test.com',
      password: 'WrongPassword123!',
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 for non-existent email', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'nobody@test.com',
      password: 'Password123!',
    });
    expect(res.status).toBe(401);
  });

  it('blocks INACTIVE users from logging in', async () => {
    await createTestUser({ email: 'inactive@test.com', status: 'INACTIVE' });

    const res = await request(app).post('/api/auth/login').send({
      email: 'inactive@test.com',
      password: 'Password123!',
    });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/deactivated/i);
  });
});

// ── Refresh ───────────────────────────────────────────────────────────────────

describe('POST /api/auth/refresh', () => {
  it('issues a new token pair from a valid refresh token', async () => {
    await createTestUser({ email: 'refresh@test.com' });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'refresh@test.com',
      password: 'Password123!',
    });

    const { refreshToken } = loginRes.body.data;

    const refreshRes = await request(app).post('/api/auth/refresh').send({ refreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data).toHaveProperty('accessToken');
    expect(refreshRes.body.data).toHaveProperty('refreshToken');
    // New refresh token must differ from old (rotation)
    expect(refreshRes.body.data.refreshToken).not.toBe(refreshToken);
  });

  it('rejects an already-rotated (reused) refresh token', async () => {
    await createTestUser({ email: 'rotate@test.com' });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'rotate@test.com',
      password: 'Password123!',
    });
    const { refreshToken } = loginRes.body.data;

    // First refresh — consumes the original token
    await request(app).post('/api/auth/refresh').send({ refreshToken });

    // Second refresh with the original token — should fail
    const reuseRes = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(reuseRes.status).toBe(401);
  });

  it('rejects an invalid refresh token', async () => {
    const res = await request(app).post('/api/auth/refresh').send({
      refreshToken: 'completely-fake-token',
    });
    expect(res.status).toBe(401);
  });
});

// ── Logout ────────────────────────────────────────────────────────────────────

describe('POST /api/auth/logout', () => {
  it('logs out and invalidates the refresh token', async () => {
    await createTestUser({ email: 'logout@test.com' });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'logout@test.com',
      password: 'Password123!',
    });
    const { refreshToken } = loginRes.body.data;

    const logoutRes = await request(app).post('/api/auth/logout').send({ refreshToken });
    expect(logoutRes.status).toBe(200);

    // Refresh token should now be invalid
    const refreshRes = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refreshRes.status).toBe(401);
  });
});

// ── Inactive user blocked on protected routes ─────────────────────────────────

describe('Inactive user JWT rejected on protected routes', () => {
  it('blocks an INACTIVE user even with a valid access token', async () => {
    // 1. Create active user and log in (get valid token)
    const user = await createTestUser({ email: 'willdeactivate@test.com' });
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'willdeactivate@test.com',
      password: 'Password123!',
    });
    const { accessToken } = loginRes.body.data;

    // 2. Deactivate user directly in DB
    await prisma.user.update({
      where: { id: user.id },
      data: { status: 'INACTIVE' },
    });

    // 3. Request with still-valid JWT — should be blocked
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/deactivated/i);
  });
});
