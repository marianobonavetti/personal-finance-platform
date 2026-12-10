import { Account, ACCOUNT_TYPES, type AccountType } from '../account/account.js';
import { Category, type CategoryKind } from '../category/category.js';
import { toCurrencyCode } from '../money/currency.js';
import { Money } from '../money/money.js';
import { DomainError } from '../shared/domain-error.js';
import { AccountId, CategoryId, TransactionId, type UserId } from '../shared/identifiers.js';
import { LocalDate } from '../shared/local-date.js';
import {
  Transaction,
  TRANSACTION_KINDS,
  TRANSACTION_SOURCES,
  type TransactionKind,
} from '../transaction/transaction.js';
import type { FieldValue, Fields } from './lww-record.js';

/**
 * Wire representation of the aggregates that replicate between devices.
 * Every synced record is a flat map of fields, each versioned by an HLC, so two
 * devices editing different fields of the same record never conflict.
 */
export const SYNCED_ENTITIES = ['account', 'category', 'transaction'] as const;
export type SyncedEntity = (typeof SYNCED_ENTITIES)[number];

/** Field that turns a record into a tombstone. Deletes are never physical. */
export const DELETED_FIELD = 'deleted';

export const ENTITY_FIELDS = {
  account: ['name', 'type', 'currency', 'institution', 'archived', DELETED_FIELD],
  category: ['name', 'kind', 'parentId', DELETED_FIELD],
  transaction: [
    'accountId',
    'kind',
    'amountMinor',
    'currency',
    'occurredOn',
    'description',
    'categoryId',
    'source',
    'voided',
    DELETED_FIELD,
  ],
} as const satisfies Record<SyncedEntity, readonly string[]>;

/** One write made on a device: some fields of one record, stamped with an HLC. */
export interface Change {
  /** Idempotency key of the operation, generated on the device. */
  readonly opId: string;
  readonly entity: SyncedEntity;
  readonly id: string;
  readonly fields: Fields;
  readonly hlc: string;
}

export function isSyncedEntity(value: string): value is SyncedEntity {
  return (SYNCED_ENTITIES as readonly string[]).includes(value);
}

export function isDeleted(fields: Fields): boolean {
  return fields[DELETED_FIELD] === true;
}

/** Rejects fields that the entity does not have. */
export function assertKnownFields(entity: SyncedEntity, fields: Fields): void {
  const allowed: readonly string[] = ENTITY_FIELDS[entity];
  for (const name of Object.keys(fields)) {
    if (!allowed.includes(name)) {
      throw new DomainError('unknown_field', `"${name}" is not a field of ${entity}`);
    }
  }
}

/**
 * Checks that a live (not deleted) record satisfies every domain rule by
 * rebuilding its aggregate. Tombstones are always valid.
 */
export function assertValidRecord(
  entity: SyncedEntity,
  id: string,
  ownerId: UserId,
  fields: Fields,
): void {
  assertKnownFields(entity, fields);
  if (isDeleted(fields)) return;
  switch (entity) {
    case 'account':
      accountFromFields(id, ownerId, fields);
      return;
    case 'category':
      categoryFromFields(id, ownerId, fields);
      return;
    case 'transaction':
      transactionFromFields(id, ownerId, fields);
      return;
  }
}

export function accountToFields(account: Account): Fields {
  const s = account.toSnapshot();
  return {
    name: s.name,
    type: s.type,
    currency: s.currency,
    institution: s.institution,
    archived: s.archived,
    deleted: false,
  };
}

export function accountFromFields(id: string, ownerId: UserId, fields: Fields): Account {
  const institution = optionalString(fields, 'institution');
  const account = Account.open({
    id: AccountId(id),
    ownerId,
    name: requireString(fields, 'name'),
    type: requireOneOf(fields, 'type', ACCOUNT_TYPES) satisfies AccountType,
    currency: toCurrencyCode(requireString(fields, 'currency')),
    ...(institution === null ? {} : { institution }),
  });
  return optionalBoolean(fields, 'archived') ? account.archive() : account;
}

export function categoryToFields(category: Category): Fields {
  const s = category.toSnapshot();
  return { name: s.name, kind: s.kind, parentId: s.parentId, deleted: false };
}

export function categoryFromFields(id: string, ownerId: UserId, fields: Fields): Category {
  const parentId = optionalString(fields, 'parentId');
  return Category.create({
    id: CategoryId(id),
    ownerId,
    name: requireString(fields, 'name'),
    kind: requireOneOf(fields, 'kind', ['EXPENSE', 'INCOME'] as const) satisfies CategoryKind,
    parentId: parentId === null ? null : CategoryId(parentId),
  });
}

export function transactionToFields(transaction: Transaction): Fields {
  const s = transaction.toSnapshot();
  return {
    accountId: s.accountId,
    kind: s.kind,
    amountMinor: s.amount.minorUnits.toString(),
    currency: s.amount.currency,
    occurredOn: s.occurredOn.toString(),
    description: s.description,
    categoryId: s.categoryId,
    source: s.source,
    voided: s.voided,
    deleted: false,
  };
}

export function transactionFromFields(id: string, ownerId: UserId, fields: Fields): Transaction {
  const amountMinor = requireString(fields, 'amountMinor');
  if (!/^-?\d+$/.test(amountMinor)) {
    throw new DomainError('invalid_amount', `"${amountMinor}" is not an integer amount`);
  }
  const categoryId = optionalString(fields, 'categoryId');
  const input = {
    id: TransactionId(id),
    ownerId,
    accountId: AccountId(requireString(fields, 'accountId')),
    amount: Money.ofMinor(BigInt(amountMinor), requireString(fields, 'currency')),
    occurredOn: LocalDate.parse(requireString(fields, 'occurredOn')),
    description: optionalString(fields, 'description') ?? '',
    categoryId: categoryId === null ? null : CategoryId(categoryId),
    source: requireOneOf(fields, 'source', TRANSACTION_SOURCES),
  };
  const kind: TransactionKind = requireOneOf(fields, 'kind', TRANSACTION_KINDS);
  const transaction =
    kind === 'EXPENSE' ? Transaction.recordExpense(input) : Transaction.recordIncome(input);
  return optionalBoolean(fields, 'voided') ? transaction.void() : transaction;
}

function read(fields: Fields, name: string): FieldValue | undefined {
  return Object.hasOwn(fields, name) ? fields[name] : undefined;
}

function requireString(fields: Fields, name: string): string {
  const value = read(fields, name);
  if (typeof value !== 'string') {
    throw new DomainError('invalid_field', `"${name}" must be a string`);
  }
  return value;
}

function optionalString(fields: Fields, name: string): string | null {
  const value = read(fields, name);
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new DomainError('invalid_field', `"${name}" must be a string or null`);
  }
  return value;
}

function optionalBoolean(fields: Fields, name: string): boolean {
  const value = read(fields, name);
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') {
    throw new DomainError('invalid_field', `"${name}" must be a boolean`);
  }
  return value;
}

function requireOneOf<const T extends string>(
  fields: Fields,
  name: string,
  options: readonly T[],
): T {
  const value = requireString(fields, name);
  if (!(options as readonly string[]).includes(value)) {
    throw new DomainError('invalid_field', `"${name}" must be one of ${options.join(', ')}`);
  }
  return value as T;
}
