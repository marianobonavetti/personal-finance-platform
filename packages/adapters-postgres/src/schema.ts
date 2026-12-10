import { sql } from 'drizzle-orm';
import { bigint, boolean, date, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Drizzle mirror of supabase/migrations. The SQL migrations are the source of
 * truth (they also carry RLS policies); keep this file in step with them.
 */

const syncColumns = {
  fieldVersions: jsonb('field_versions').$type<Record<string, string>>().notNull().default({}),
  deleted: boolean('deleted').notNull().default(false),
  syncSeq: bigint('sync_seq', { mode: 'number' })
    .notNull()
    .default(sql`nextval('public.sync_seq')`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  currency: text('currency').notNull(),
  institution: text('institution'),
  archived: boolean('archived').notNull().default(false),
  ...syncColumns,
});

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  parentId: uuid('parent_id'),
  ...syncColumns,
});

export const transactions = pgTable('transactions', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull(),
  accountId: uuid('account_id').notNull(),
  kind: text('kind').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  currency: text('currency').notNull(),
  occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
  description: text('description').notNull().default(''),
  categoryId: uuid('category_id'),
  source: text('source').notNull().default('MANUAL'),
  voided: boolean('voided').notNull().default(false),
  ...syncColumns,
});
