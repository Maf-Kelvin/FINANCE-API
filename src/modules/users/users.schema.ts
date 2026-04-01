import { z } from 'zod';

export const createUserSchema = z.object({
  body: z.object({
    name: z.string().min(2).max(100),
    email: z.string().email().toLowerCase(),
    password: z
      .string()
      .min(8)
      .regex(/[A-Z]/, 'Must contain uppercase')
      .regex(/[0-9]/, 'Must contain number')
      .regex(/[^A-Za-z0-9]/, 'Must contain special character'),
    role: z.enum(['VIEWER', 'ANALYST', 'ADMIN']).default('VIEWER'),
  }),
});

export const updateUserSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid user ID') }),
  body: z.object({
    name: z.string().min(2).max(100).optional(),
    email: z.string().email().toLowerCase().optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

export const updateRoleSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid user ID') }),
  body: z.object({
    role: z.enum(['VIEWER', 'ANALYST', 'ADMIN']),
  }),
});

export const updateStatusSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid user ID') }),
  body: z.object({
    status: z.enum(['ACTIVE', 'INACTIVE']),
  }),
});

export const userIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid user ID') }),
});

export const listUsersSchema = z.object({
  query: z.object({
    page:   z.coerce.number().int().min(1).default(1),
    limit:  z.coerce.number().int().min(1).max(100).default(20),
    role:   z.enum(['VIEWER', 'ANALYST', 'ADMIN']).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    search: z.string().optional(),
  }),
});

export type CreateUserInput  = z.infer<typeof createUserSchema>['body'];
export type UpdateUserInput  = z.infer<typeof updateUserSchema>['body'];
export type UpdateRoleInput  = z.infer<typeof updateRoleSchema>['body'];
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>['body'];
export type ListUsersQuery   = z.infer<typeof listUsersSchema>['query'];
