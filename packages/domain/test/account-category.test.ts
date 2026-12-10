import { describe, expect, it } from 'vitest';
import { Account, Category, UserId } from '../src/index.js';
import { accountId, categoryId, userId } from './fixtures.js';

describe('Account', () => {
  it('opens with a trimmed name and is not archived', () => {
    const account = Account.open({
      id: accountId,
      ownerId: userId,
      name: ' Efectivo ',
      type: 'CASH',
      currency: 'ARS',
    });
    expect(account.toSnapshot()).toMatchObject({ name: 'Efectivo', institution: null });
    expect(account.archive().isArchived).toBe(true);
  });

  it('requires a name', () => {
    expect(() =>
      Account.open({ id: accountId, ownerId: userId, name: ' ', type: 'BANK', currency: 'ARS' }),
    ).toThrow(expect.objectContaining({ code: 'invalid_account_name' }));
  });
});

describe('Category', () => {
  it('cannot be its own parent', () => {
    expect(() =>
      Category.create({
        id: categoryId,
        ownerId: userId,
        name: 'Hogar',
        kind: 'EXPENSE',
        parentId: categoryId,
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid_category_parent' }));
  });
});

describe('identifiers', () => {
  it('only accept UUIDs', () => {
    expect(() => UserId('not-a-uuid')).toThrow(expect.objectContaining({ code: 'invalid_id' }));
  });
});
