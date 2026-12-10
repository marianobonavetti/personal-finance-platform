import { DomainError } from './domain-error.js';

declare const brand: unique symbol;

/** Nominal typing helper: a string that the compiler will not mix with other ids. */
export type Branded<T, B extends string> = T & { readonly [brand]: B };

export type UserId = Branded<string, 'UserId'>;
export type AccountId = Branded<string, 'AccountId'>;
export type CategoryId = Branded<string, 'CategoryId'>;
export type TransactionId = Branded<string, 'TransactionId'>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertUuid(value: string, kind: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new DomainError('invalid_id', `${kind} must be a UUID, got "${value}"`);
  }
}

export const UserId = (value: string): UserId => {
  assertUuid(value, 'UserId');
  return value as UserId;
};

export const AccountId = (value: string): AccountId => {
  assertUuid(value, 'AccountId');
  return value as AccountId;
};

export const CategoryId = (value: string): CategoryId => {
  assertUuid(value, 'CategoryId');
  return value as CategoryId;
};

export const TransactionId = (value: string): TransactionId => {
  assertUuid(value, 'TransactionId');
  return value as TransactionId;
};
