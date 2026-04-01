import { PrismaClient, RecordType, Prisma } from '@prisma/client';
import type { ListRecordsQuery } from './records.schema';

const prisma = new PrismaClient();

// Fields returned on all record queries
export const RECORD_SELECT = {
  id:        true,
  userId:    true,
  amount:    true,
  type:      true,
  category:  true,
  date:      true,
  notes:     true,
  currency:  true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: { id: true, name: true, email: true },
  },
} as const;

/**
 * Build the shared WHERE clause for listing/counting records.
 * Always excludes soft-deleted records.
 */
function buildWhere(
  query: ListRecordsQuery,
  requestingUserId: string,
  isAdmin: boolean,
): Prisma.FinancialRecordWhereInput {
  return {
    deletedAt: null,                            // never return soft-deleted records

    // Admins can filter by any userId; others only see their own
    userId: isAdmin && query.userId
      ? query.userId
      : isAdmin
        ? undefined
        : requestingUserId,

    ...(query.type     && { type: query.type as RecordType }),
    ...(query.category && { category: { contains: query.category, mode: 'insensitive' } }),

    ...(query.dateFrom || query.dateTo
      ? {
          date: {
            ...(query.dateFrom && { gte: query.dateFrom }),
            ...(query.dateTo   && { lte: query.dateTo }),
          },
        }
      : {}),

    ...(query.search && {
      OR: [
        { category: { contains: query.search, mode: 'insensitive' } },
        { notes:    { contains: query.search, mode: 'insensitive' } },
      ],
    }),
  };
}

export async function findManyRecords(
  query: ListRecordsQuery,
  requestingUserId: string,
  isAdmin: boolean,
) {
  const where = buildWhere(query, requestingUserId, isAdmin);
  const skip  = (query.page - 1) * query.limit;

  const [records, total] = await Promise.all([
    prisma.financialRecord.findMany({
      where,
      select: RECORD_SELECT,
      skip,
      take: query.limit,
      orderBy: { [query.sortBy]: query.sortOrder },
    }),
    prisma.financialRecord.count({ where }),
  ]);

  return { records, total };
}

export async function findRecordById(id: string) {
  return prisma.financialRecord.findFirst({
    where: { id, deletedAt: null },
    select: RECORD_SELECT,
  });
}

export async function createRecord(
  userId: string,
  data: {
    amount: number;
    type: RecordType;
    category: string;
    date: Date;
    notes?: string;
    currency: string;
  },
) {
  return prisma.financialRecord.create({
    data: {
      userId,
      amount:   new Prisma.Decimal(data.amount),
      type:     data.type,
      category: data.category,
      date:     data.date,
      notes:    data.notes,
      currency: data.currency,
    },
    select: RECORD_SELECT,
  });
}

export async function updateRecord(
  id: string,
  data: {
    amount?:   number;
    type?:     RecordType;
    category?: string;
    date?:     Date;
    notes?:    string | null;
  },
) {
  return prisma.financialRecord.update({
    where: { id },
    data: {
      ...data,
      ...(data.amount !== undefined && { amount: new Prisma.Decimal(data.amount) }),
    },
    select: RECORD_SELECT,
  });
}

export async function softDeleteRecord(id: string) {
  return prisma.financialRecord.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
}
