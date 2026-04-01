import { PrismaClient, Role, UserStatus, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { env } from '../../config/env';
import {
  ConflictError,
  NotFoundError,
  ForbiddenError,
} from '../../utils/errors';
import { writeAuditLog, diffObjects } from '../../utils/audit';
import { deleteAllUserTokens } from '../auth/token.repository';
import type {
  CreateUserInput,
  UpdateUserInput,
  UpdateRoleInput,
  UpdateStatusInput,
  ListUsersQuery,
} from './users.schema';

const prisma = new PrismaClient();

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function listUsers(query: ListUsersQuery) {
  const { page, limit, role, status, search } = query;
  const skip = (page - 1) * limit;

  const where = {
    ...(role && { role: role as Role }),
    ...(status && { status: status as UserStatus }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' as const } },
        { email: { contains: search, mode: 'insensitive' as const } },
      ],
    }),
  };

  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, select: USER_SELECT, skip, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.user.count({ where }),
  ]);

  return {
    users,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getUserById(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: USER_SELECT });
  if (!user) throw new NotFoundError('User');
  return user;
}

export async function createUser(input: CreateUserInput, actorId: string) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw new ConflictError('Email already in use');

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role as Role,
    },
    select: USER_SELECT,
  });

  await writeAuditLog({
    userId: actorId,
    action: 'CREATE_USER',
    entityId: user.id,
  });

  return user;
}

export async function updateUser(id: string, input: UpdateUserInput, actorId: string) {
  const existing = await prisma.user.findUnique({ where: { id }, select: USER_SELECT });
  if (!existing) throw new NotFoundError('User');

  if (input.email && input.email !== existing.email) {
    const conflict = await prisma.user.findUnique({ where: { email: input.email } });
    if (conflict) throw new ConflictError('Email already in use');
  }

  const updated = await prisma.user.update({
    where: { id },
    data: input,
    select: USER_SELECT,
  });

  const changes = diffObjects(
    existing as unknown as Record<string, unknown>,
    updated as unknown as Record<string, unknown>,
  );

  await writeAuditLog({
    userId: actorId,
    action: 'UPDATE_USER',
    entityId: id,
    changes: changes as Prisma.InputJsonValue, // ✅ FIX
  });

  return updated;
}

export async function updateRole(id: string, input: UpdateRoleInput, actorId: string) {
  if (id === actorId && input.role !== 'ADMIN') {
    throw new ForbiddenError('You cannot change your own role');
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: USER_SELECT });
  if (!existing) throw new NotFoundError('User');

  const updated = await prisma.user.update({
    where: { id },
    data: { role: input.role as Role },
    select: USER_SELECT,
  });

  await writeAuditLog({
    userId: actorId,
    action: 'UPDATE_USER_ROLE',
    entityId: id,
    changes: {
      role: { old: existing.role, new: updated.role },
    } as Prisma.InputJsonValue, // ✅ FIX
  });

  return updated;
}

export async function updateStatus(id: string, input: UpdateStatusInput, actorId: string) {
  if (id === actorId && input.status === 'INACTIVE') {
    throw new ForbiddenError('You cannot deactivate your own account');
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: USER_SELECT });
  if (!existing) throw new NotFoundError('User');

  const updated = await prisma.user.update({
    where: { id },
    data: { status: input.status as UserStatus },
    select: USER_SELECT,
  });

  if (input.status === 'INACTIVE') {
    await deleteAllUserTokens(id);
  }

  await writeAuditLog({
    userId: actorId,
    action: 'UPDATE_USER_STATUS',
    entityId: id,
    changes: {
      status: { old: existing.status, new: updated.status },
    } as Prisma.InputJsonValue, // ✅ FIX
  });

  return updated;
}

export async function deleteUser(id: string, actorId: string) {
  if (id === actorId) {
    throw new ForbiddenError('You cannot delete your own account');
  }

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('User');

  await prisma.user.delete({ where: { id } });

  await writeAuditLog({
    userId: actorId,
    action: 'DELETE_USER',
    entityId: id,
  });
}