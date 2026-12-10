import type { ChangeResult, PullResult, PushResult, SyncedRecord } from '@pfp/application';
import { ENTITY_FIELDS, SYNCED_ENTITIES, type Change } from '@pfp/domain';
import { z } from 'zod';

/**
 * HTTP contract between the PWA and the BFF. Both sides import these schemas, so
 * a breaking change fails type checking on both ends.
 */

export const MAX_PUSH_CHANGES = 500;
export const DEFAULT_PULL_LIMIT = 500;

const uuid = z.uuid();
const hlc = z.string().regex(/^\d{15}-\d{5}-[a-z0-9]{1,16}$/, 'invalid HLC timestamp');
const fieldValue = z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]);
const fieldName = z.enum([...new Set(Object.values(ENTITY_FIELDS).flat())]);
const fields = z.partialRecord(fieldName, fieldValue);

export const changeSchema = z.object({
  opId: uuid,
  entity: z.enum(SYNCED_ENTITIES),
  id: uuid,
  fields: fields.refine((value) => Object.keys(value).length > 0, 'fields cannot be empty'),
  hlc,
}) satisfies z.ZodType<Change>;

export const pushRequestSchema = z.object({
  changes: z.array(changeSchema).max(MAX_PUSH_CHANGES),
});
export type PushRequest = z.infer<typeof pushRequestSchema>;

export const changeResultSchema = z.object({
  opId: z.string(),
  status: z.enum(['applied', 'rejected']),
  code: z.string().optional(),
}) satisfies z.ZodType<ChangeResult>;

export const pushResponseSchema = z.object({
  results: z.array(changeResultSchema),
}) satisfies z.ZodType<PushResult>;

export const pullQuerySchema = z.object({
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(DEFAULT_PULL_LIMIT),
});

export const syncedRecordSchema = z.object({
  entity: z.enum(SYNCED_ENTITIES),
  id: z.string(),
  fields: z.record(z.string(), fieldValue),
  versions: z.record(z.string(), hlc),
}) satisfies z.ZodType<SyncedRecord>;

export const pullResponseSchema = z.object({
  records: z.array(syncedRecordSchema),
  cursor: z.number().int().min(0),
  hasMore: z.boolean(),
}) satisfies z.ZodType<PullResult>;

export const signInRequestSchema = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(200),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(1).max(2000),
});

export const sessionSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Unix seconds. */
  expiresAt: z.number().int(),
  user: z.object({ id: uuid, email: z.string().nullable() }),
});
export type Session = z.infer<typeof sessionSchema>;

export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string().optional() }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
