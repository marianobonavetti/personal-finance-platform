import { describe, expect, it } from 'vitest';
import {
  Account,
  EMPTY_RECORD,
  LocalDate,
  Money,
  Transaction,
  accountFromFields,
  accountToFields,
  assertValidRecord,
  formatUuidV7,
  mergeChange,
  mergeRecords,
  serializeHlc,
  transactionFromFields,
  transactionToFields,
} from '../src/index.js';
import { accountId, transactionId, userId } from './fixtures.js';

const transaction = Transaction.recordExpense({
  id: transactionId,
  ownerId: userId,
  accountId,
  amount: Money.parse('1234.56', 'ARS'),
  occurredOn: LocalDate.parse('2026-12-10'),
  description: 'Kiosco',
});

describe('synced entity fields', () => {
  it('round-trips a transaction through its fields', () => {
    const fields = transactionToFields(transaction);
    expect(fields).toMatchObject({ amountMinor: '123456', currency: 'ARS', deleted: false });
    const back = transactionFromFields(transactionId, userId, fields);
    expect(back.toSnapshot()).toEqual(transaction.toSnapshot());
  });

  it('round-trips an archived account', () => {
    const account = Account.open({
      id: accountId,
      ownerId: userId,
      name: 'Caja de ahorro',
      type: 'BANK',
      currency: 'ARS',
      institution: 'Banco Provincia',
    }).archive();
    const back = accountFromFields(accountId, userId, accountToFields(account));
    expect(back.toSnapshot()).toEqual(account.toSnapshot());
  });

  it('rejects records that break domain rules', () => {
    const fields = { ...transactionToFields(transaction), amountMinor: '0' };
    expect(() => {
      assertValidRecord('transaction', transactionId, userId, fields);
    }).toThrow(expect.objectContaining({ code: 'invalid_amount' }));
  });

  it('rejects incomplete records, unknown fields and wrong types', () => {
    const check = (fields: Record<string, string | boolean | null>) => () => {
      assertValidRecord('account', accountId, userId, fields);
    };
    expect(check({ name: 'Efectivo' })).toThrow(expect.objectContaining({ code: 'invalid_field' }));
    expect(check({ name: 'x', type: 'CASH', currency: 'ARS', color: 'red' })).toThrow(
      expect.objectContaining({ code: 'unknown_field' }),
    );
    expect(check({ name: 'x', type: 'CASH', currency: 'ARS', archived: 'yes' })).toThrow(
      expect.objectContaining({ code: 'invalid_field' }),
    );
  });

  it('accepts tombstones without the rest of the fields', () => {
    expect(() => {
      assertValidRecord('transaction', transactionId, userId, { deleted: true });
    }).not.toThrow();
  });
});

describe('mergeRecords', () => {
  const hlc = (wallTime: number, nodeId: string) => serializeHlc({ wallTime, counter: 0, nodeId });

  it('keeps the newest version of every field from both replicas', () => {
    const phone = mergeChange(EMPTY_RECORD, { name: 'A', amount: 1 }, hlc(1, 'phone')).record;
    const laptop = mergeChange(phone, { amount: 2 }, hlc(2, 'laptop')).record;
    const phoneLater = mergeChange(phone, { name: 'B' }, hlc(3, 'phone')).record;

    const merged = mergeRecords(phoneLater, laptop);
    expect(merged.record.fields).toEqual({ name: 'B', amount: 2 });
    expect(merged.appliedFields).toEqual(['amount']);
    expect(mergeRecords(laptop, phoneLater).record).toEqual(merged.record);
    expect(mergeRecords(merged.record, merged.record).appliedFields).toEqual([]);
  });
});

describe('formatUuidV7', () => {
  it('encodes the time and sets version and variant bits', () => {
    const id = formatUuidV7(0x0193b9a0ffff, new Uint8Array(10).fill(0xff));
    expect(id).toBe('0193b9a0-ffff-7fff-bfff-ffffffffffff');
  });

  it('sorts by creation time', () => {
    const random = new Uint8Array(10);
    expect(formatUuidV7(1000, random) < formatUuidV7(1001, random)).toBe(true);
  });
});
