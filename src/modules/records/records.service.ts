import { RecordType, Prisma } from '@prisma/client';
import { NotFoundError, ForbiddenError } from '../../utils/errors';
import { writeAuditLog, diffObjects } from '../../utils/audit';
import { invalidateDashboardCache } from '../dashboard/dashboard.cache';
import * as repo from './records.repository';
import type { CreateRecordInput, UpdateRecordInput, ListRecordsQuery } from './records.schema';

type Actor = { id: string; role: string };

function isAdmin(actor: Actor): boolean {
  return actor.role === 'ADMIN';
}

async function getExistingRecord(id: string) {
  const record = await repo.findRecordById(id);
  if (!record) throw new NotFoundError('Financial record');
  return record;
}

function assertOwnership(record: { userId: string }, actor: Actor): void {
  if (!isAdmin(actor) && record.userId !== actor.id) {
    throw new ForbiddenError('You do not have access to this record');
  }
}

export async function listRecords(query: ListRecordsQuery, actor: Actor) {
  const { records, total } = await repo.findManyRecords(query, actor.id, isAdmin(actor));

  return {
    records: records.map(normaliseRecord),
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getRecord(id: string, actor: Actor) {
  const record = await getExistingRecord(id);
  assertOwnership(record, actor);
  return normaliseRecord(record);
}

export async function createRecord(input: CreateRecordInput, actor: Actor) {
  const record = await repo.createRecord(actor.id, {
    amount: input.amount,
    type: input.type as RecordType,
    category: input.category,
    date: input.date,
    notes: input.notes,
    currency: input.currency,
  });

  await invalidateDashboardCache();

  await writeAuditLog({
    userId: actor.id,
    action: 'CREATE_RECORD',
    entityId: record.id,
  });

  return normaliseRecord(record);
}

export async function updateRecord(id: string, input: UpdateRecordInput, actor: Actor) {
  const existing = await getExistingRecord(id);
  assertOwnership(existing, actor);

  const updated = await repo.updateRecord(id, {
    ...input,
    type: input.type as RecordType | undefined,
  });

  await invalidateDashboardCache();

  const changes = diffObjects(
    normaliseRecord(existing) as unknown as Record<string, unknown>,
    normaliseRecord(updated) as unknown as Record<string, unknown>,
  );

  await writeAuditLog({
    userId: actor.id,
    action: 'UPDATE_RECORD',
    entityId: id,
    changes: changes as Prisma.InputJsonValue, // ✅ FIX
  });

  return normaliseRecord(updated);
}

export async function deleteRecord(id: string, actor: Actor) {
  const existing = await getExistingRecord(id);
  assertOwnership(existing, actor);

  await repo.softDeleteRecord(id);

  await invalidateDashboardCache();

  await writeAuditLog({
    userId: actor.id,
    action: 'DELETE_RECORD',
    entityId: id,
  });
}

function normaliseRecord<T extends { amount: { toNumber: () => number } | number }>(
  record: T,
): Omit<T, 'amount'> & { amount: number } {
  return {
    ...record,
    amount: typeof record.amount === 'number'
      ? record.amount
      : record.amount.toNumber(),
  };
}