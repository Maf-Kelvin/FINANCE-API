import { PrismaClient, Role, RecordType } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱  Seeding database...');

  // ── Clean slate ──────────────────────────────────────────────────────────
  await prisma.auditLog.deleteMany();
  await prisma.financialRecord.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();

  // ── Users ─────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('Password123!', 12);

  const admin = await prisma.user.create({
    data: {
      name: 'Admin User',
      email: 'admin@finance.dev',
      passwordHash,
      role: Role.ADMIN,
    },
  });

  const analyst = await prisma.user.create({
    data: {
      name: 'Analyst User',
      email: 'analyst@finance.dev',
      passwordHash,
      role: Role.ANALYST,
    },
  });

  const viewer = await prisma.user.create({
    data: {
      name: 'Viewer User',
      email: 'viewer@finance.dev',
      passwordHash,
      role: Role.VIEWER,
    },
  });

  console.log('✅  Users created:', admin.email, analyst.email, viewer.email);

  // ── Financial Records ─────────────────────────────────────────────────────
  const now = new Date();
  const month = (offset: number) => {
    const d = new Date(now);
    d.setMonth(d.getMonth() - offset);
    return d;
  };

  const records = [
    // Admin's records
    { userId: admin.id, amount: 5000,  type: RecordType.INCOME,  category: 'Salary',      date: month(0), notes: 'Monthly salary' },
    { userId: admin.id, amount: 1200,  type: RecordType.EXPENSE, category: 'Rent',         date: month(0), notes: 'Office rent' },
    { userId: admin.id, amount: 350,   type: RecordType.EXPENSE, category: 'Utilities',    date: month(0) },
    { userId: admin.id, amount: 8000,  type: RecordType.INCOME,  category: 'Freelance',    date: month(1), notes: 'Client project' },
    { userId: admin.id, amount: 200,   type: RecordType.EXPENSE, category: 'Food',         date: month(1) },
    { userId: admin.id, amount: 3000,  type: RecordType.INCOME,  category: 'Consulting',   date: month(2) },

    // Analyst's records
    { userId: analyst.id, amount: 4500, type: RecordType.INCOME,  category: 'Salary',     date: month(0), notes: 'Monthly salary' },
    { userId: analyst.id, amount: 900,  type: RecordType.EXPENSE, category: 'Rent',        date: month(0) },
    { userId: analyst.id, amount: 120,  type: RecordType.EXPENSE, category: 'Transport',   date: month(0) },
    { userId: analyst.id, amount: 2000, type: RecordType.INCOME,  category: 'Freelance',   date: month(1) },
    { userId: analyst.id, amount: 450,  type: RecordType.EXPENSE, category: 'Utilities',   date: month(1) },

    // Viewer's records
    { userId: viewer.id, amount: 3200,  type: RecordType.INCOME,  category: 'Salary',     date: month(0) },
    { userId: viewer.id, amount: 800,   type: RecordType.EXPENSE, category: 'Rent',        date: month(0) },
    { userId: viewer.id, amount: 90,    type: RecordType.EXPENSE, category: 'Food',        date: month(0) },
  ];

  await prisma.financialRecord.createMany({ data: records });
  console.log(`✅  ${records.length} financial records created`);

  console.log('\n🎉  Seed complete!');
  console.log('──────────────────────────────────────────');
  console.log('  Admin:   admin@finance.dev   / Password123!');
  console.log('  Analyst: analyst@finance.dev / Password123!');
  console.log('  Viewer:  viewer@finance.dev  / Password123!');
  console.log('──────────────────────────────────────────');
}

main()
  .catch((e) => {
    console.error('❌  Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
