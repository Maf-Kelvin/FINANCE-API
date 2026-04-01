import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

export type AuditAction =
  | 'CREATE_RECORD'
  | 'UPDATE_RECORD'
  | 'DELETE_RECORD'
  | 'CREATE_USER'
  | 'UPDATE_USER'
  | 'UPDATE_USER_ROLE'
  | 'UPDATE_USER_STATUS'
  | 'DELETE_USER';

/**
 * Stronger, structured change map
 */
type ChangeMap = {
  [key: string]: {
    old: unknown;
    new: unknown;
  };
};

/**
 * Compares two objects and returns only the fields that changed.
 *
 * Example output:
 * {
 *   amount: { old: 100, new: 150 },
 *   category: { old: 'Food', new: 'Transport' }
 * }
 */
export function diffObjects(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): ChangeMap {
  const changes: ChangeMap = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

  for (const key of keys) {
    // Skip internal fields
    if (['updatedAt', 'createdAt', 'passwordHash'].includes(key)) continue;

    const oldVal = before[key];
    const newVal = after[key];

    // Normalize Prisma Decimal → number
    const normalise = (v: unknown) =>
      v && typeof v === 'object' && 'toNumber' in v
        ? (v as { toNumber: () => number }).toNumber()
        : v;

    const oldNormalized = normalise(oldVal);
    const newNormalized = normalise(newVal);

    if (oldNormalized !== newNormalized) {
      changes[key] = {
        old: oldNormalized,
        new: newNormalized,
      };
    }
  }

  return changes;
}

/**
 * Writes an audit log entry.
 * Fire-and-forget — never throws.
 */
export async function writeAuditLog(params: {
  userId: string;
  action: AuditAction;
  entityId: string;
  changes?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        entityId: params.entityId,
        // ✅ Proper Prisma JSON handling
        changes: params.changes ?? Prisma.JsonNull,
      },
    });
  } catch (err) {
    // Audit log failure must never crash the main request
    console.error('[AuditLog] Failed to write audit log:', err);
  }
}