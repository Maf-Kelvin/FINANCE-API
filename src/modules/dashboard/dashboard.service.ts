import { PrismaClient } from '@prisma/client';
import { getCache, setCache, CACHE_KEYS } from './dashboard.cache';

const prisma = new PrismaClient();

// Soft-delete filter reused in every query
const ACTIVE = { deletedAt: null };

// ─── Summary ──────────────────────────────────────────────────────────────────

export async function getSummary() {
  const cached = await getCache<ReturnType<typeof computeSummary>>(CACHE_KEYS.SUMMARY);
  if (cached) return cached;

  const result = await computeSummary();
  await setCache(CACHE_KEYS.SUMMARY, result);
  return result;
}

async function computeSummary() {
  // Single DB query — group by type to get both totals at once
  const totals = await prisma.financialRecord.groupBy({
    by: ['type'],
    where: ACTIVE,
    _sum: { amount: true },
    _count: { id: true },
  });

  const income  = totals.find((t) => t.type === 'INCOME');
  const expense = totals.find((t) => t.type === 'EXPENSE');

  const totalIncome  = income?._sum.amount?.toNumber()  ?? 0;
  const totalExpense = expense?._sum.amount?.toNumber() ?? 0;

  return {
    totalIncome,
    totalExpenses: totalExpense,
    netBalance:    totalIncome - totalExpense,
    totalRecords:  (income?._count.id ?? 0) + (expense?._count.id ?? 0),
  };
}

// ─── Category breakdown ───────────────────────────────────────────────────────

export async function getCategoryBreakdown() {
  const cached = await getCache<Awaited<ReturnType<typeof computeCategoryBreakdown>>>(CACHE_KEYS.CATEGORY);
  if (cached) return cached;

  const result = await computeCategoryBreakdown();
  await setCache(CACHE_KEYS.CATEGORY, result);
  return result;
}

async function computeCategoryBreakdown() {
  const rows = await prisma.financialRecord.groupBy({
    by: ['category', 'type'],
    where: ACTIVE,
    _sum:   { amount: true },
    _count: { id: true },
    orderBy: { _sum: { amount: 'desc' } },
  });

  return rows.map((row) => ({
    category: row.category,
    type:     row.type,
    total:    row._sum.amount?.toNumber() ?? 0,
    count:    row._count.id,
  }));
}

// ─── Monthly trends ───────────────────────────────────────────────────────────

export async function getMonthlyTrends() {
  const cached = await getCache<Awaited<ReturnType<typeof computeMonthlyTrends>>>(CACHE_KEYS.TRENDS);
  if (cached) return cached;

  const result = await computeMonthlyTrends();
  await setCache(CACHE_KEYS.TRENDS, result);
  return result;
}

async function computeMonthlyTrends() {
  // Raw SQL for DATE_TRUNC — not available in Prisma groupBy
  const rows = await prisma.$queryRaw<
    { month: Date; type: string; total: string; count: bigint }[]
  >`
    SELECT
      DATE_TRUNC('month', date)  AS month,
      type,
      SUM(amount)::text          AS total,
      COUNT(*)                   AS count
    FROM financial_records
    WHERE deleted_at IS NULL
    GROUP BY DATE_TRUNC('month', date), type
    ORDER BY DATE_TRUNC('month', date) ASC
  `;

  // Group by month for clean frontend consumption
  const monthMap = new Map<string, { month: string; income: number; expense: number }>();

  for (const row of rows) {
    const key   = row.month.toISOString().slice(0, 7); // "2024-01"
    const total = parseFloat(row.total);

    if (!monthMap.has(key)) {
      monthMap.set(key, { month: key, income: 0, expense: 0 });
    }

    const entry = monthMap.get(key)!;
    if (row.type === 'INCOME')  entry.income  += total;
    if (row.type === 'EXPENSE') entry.expense += total;
  }

  return Array.from(monthMap.values()).map((m) => ({
    ...m,
    net: m.income - m.expense,
  }));
}

// ─── Weekly trends ────────────────────────────────────────────────────────────

export async function getWeeklyTrends() {
  const rows = await prisma.$queryRaw<
    { week: Date; type: string; total: string; count: bigint }[]
  >`
    SELECT
      DATE_TRUNC('week', date)   AS week,
      type,
      SUM(amount)::text          AS total,
      COUNT(*)                   AS count
    FROM financial_records
    WHERE deleted_at IS NULL
    GROUP BY DATE_TRUNC('week', date), type
    ORDER BY DATE_TRUNC('week', date) ASC
  `;

  const weekMap = new Map<string, { week: string; income: number; expense: number }>();

  for (const row of rows) {
    const key   = row.week.toISOString().slice(0, 10);
    const total = parseFloat(row.total);

    if (!weekMap.has(key)) {
      weekMap.set(key, { week: key, income: 0, expense: 0 });
    }

    const entry = weekMap.get(key)!;
    if (row.type === 'INCOME')  entry.income  += total;
    if (row.type === 'EXPENSE') entry.expense += total;
  }

  return Array.from(weekMap.values()).map((w) => ({
    ...w,
    net: w.income - w.expense,
  }));
}

// ─── Recent activity ──────────────────────────────────────────────────────────

export async function getRecentActivity(limit = 10) {
  const cached = await getCache<Awaited<ReturnType<typeof computeRecentActivity>>>(CACHE_KEYS.RECENT);
  if (cached) return cached;

  const result = await computeRecentActivity(limit);
  await setCache(CACHE_KEYS.RECENT, result);
  return result;
}

async function computeRecentActivity(limit: number) {
  const records = await prisma.financialRecord.findMany({
    where:   ACTIVE,
    select: {
      id: true, amount: true, type: true, category: true, date: true, notes: true,
      user: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take:    Math.min(limit, 50), // hard cap
  });

  return records.map((r) => ({
    ...r,
    amount: r.amount.toNumber(),
  }));
}
