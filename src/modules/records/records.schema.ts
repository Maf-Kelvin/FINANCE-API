import { z } from 'zod';

// ── Reusable amount validator ──────────────────────────────────────────────────
// Amounts must be positive. Type consistency enforced in service layer.
const amountSchema = z
  .number({ invalid_type_error: 'Amount must be a number' })
  .positive('Amount must be a positive number')
  .max(999_999_999_99, 'Amount exceeds maximum allowed value')
  .multipleOf(0.01, 'Amount cannot have more than 2 decimal places');

export const createRecordSchema = z.object({
  body: z.object({
    amount:   amountSchema,
    type:     z.enum(['INCOME', 'EXPENSE']),
    category: z.string().min(1, 'Category is required').max(100),
    date:     z.coerce.date({ invalid_type_error: 'Invalid date format' }),
    notes:    z.string().max(500).optional(),
    currency: z.string().length(3, 'Currency must be a 3-letter ISO code').default('USD'),
  }),
});

export const updateRecordSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid record ID') }),
  body: z.object({
    amount:   amountSchema.optional(),
    type:     z.enum(['INCOME', 'EXPENSE']).optional(),
    category: z.string().min(1).max(100).optional(),
    date:     z.coerce.date().optional(),
    notes:    z.string().max(500).optional().nullable(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  }),
});

export const recordIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid record ID') }),
});

export const listRecordsSchema = z.object({
  query: z.object({
    page:        z.coerce.number().int().min(1).default(1),
    limit:       z.coerce.number().int().min(1).max(100).default(20),
    type:        z.enum(['INCOME', 'EXPENSE']).optional(),
    category:    z.string().optional(),
    dateFrom:    z.coerce.date().optional(),
    dateTo:      z.coerce.date().optional(),
    search:      z.string().optional(),          // search in notes/category
    sortBy:      z.enum(['date', 'amount', 'createdAt']).default('date'),
    sortOrder:   z.enum(['asc', 'desc']).default('desc'),
    userId:      z.string().uuid().optional(),   // admin filter by user
  }).refine(
    (data) => {
      if (data.dateFrom && data.dateTo) {
        return data.dateFrom <= data.dateTo;
      }
      return true;
    },
    { message: 'dateFrom must be before or equal to dateTo', path: ['dateFrom'] },
  ),
});

export type CreateRecordInput = z.infer<typeof createRecordSchema>['body'];
export type UpdateRecordInput = z.infer<typeof updateRecordSchema>['body'];
export type ListRecordsQuery  = z.infer<typeof listRecordsSchema>['query'];
