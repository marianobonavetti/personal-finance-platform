import {
  Account,
  AccountId,
  Category,
  CategoryId,
  DELETED_FIELD,
  DomainError,
  EMPTY_RECORD,
  LocalDate,
  Money,
  Transaction,
  TransactionId,
  accountFromFields,
  accountToFields,
  assertValidRecord,
  categoryFromFields,
  categoryToFields,
  isDeleted,
  mergeChange,
  toCurrencyCode,
  transactionFromFields,
  transactionToFields,
  type AccountType,
  type CategoryKind,
  type FieldValue,
  type Fields,
  type SyncedEntity,
  type TransactionKind,
  type UserId,
} from '@pfp/domain';
import type { Clock, IdGenerator } from '../shared/ports.js';
import { DeviceClock } from './device-clock.js';
import type { LocalStore, LocalUnitOfWork } from './local-store.js';

export interface OpenAccountInput {
  readonly name: string;
  readonly type: AccountType;
  readonly currency: string;
  readonly institution?: string;
}

export interface CreateCategoryInput {
  readonly name: string;
  readonly kind: CategoryKind;
  readonly parentId?: string | null;
}

export interface RecordTransactionInput {
  readonly kind: TransactionKind;
  readonly accountId: string;
  /** Decimal string in the account's currency, e.g. "1234.50". */
  readonly amount: string;
  /** YYYY-MM-DD */
  readonly occurredOn: string;
  readonly description: string;
  readonly categoryId?: string | null;
}

export type UpdateTransactionInput = Partial<Omit<RecordTransactionInput, 'kind'>>;

export interface TransactionQuery {
  /** Inclusive YYYY-MM-DD bounds. */
  readonly from?: string;
  readonly to?: string;
}

/**
 * Local-first use cases for the user's ledger. Every write is validated by the
 * domain, applied to the local store and queued in the outbox in one atomic step,
 * so it works the same with or without network.
 */
export class Ledger {
  private readonly deviceClock: DeviceClock;

  constructor(
    private readonly store: LocalStore,
    private readonly ids: IdGenerator,
    clock: Clock,
    private readonly ownerId: UserId,
  ) {
    this.deviceClock = new DeviceClock(clock, ids);
  }

  async openAccount(input: OpenAccountInput): Promise<AccountId> {
    const account = Account.open({
      id: AccountId(this.ids.newId()),
      ownerId: this.ownerId,
      name: input.name,
      type: input.type,
      currency: toCurrencyCode(input.currency),
      ...(input.institution ? { institution: input.institution } : {}),
    });
    await this.store.transaction((tx) =>
      this.write(tx, 'account', account.id, accountToFields(account)),
    );
    return account.id;
  }

  async archiveAccount(id: string): Promise<void> {
    await this.store.transaction((tx) => this.write(tx, 'account', id, { archived: true }));
  }

  async createCategory(input: CreateCategoryInput): Promise<CategoryId> {
    const category = Category.create({
      id: CategoryId(this.ids.newId()),
      ownerId: this.ownerId,
      name: input.name,
      kind: input.kind,
      parentId: input.parentId ? CategoryId(input.parentId) : null,
    });
    await this.store.transaction((tx) =>
      this.write(tx, 'category', category.id, categoryToFields(category)),
    );
    return category.id;
  }

  async recordTransaction(input: RecordTransactionInput): Promise<TransactionId> {
    const id = TransactionId(this.ids.newId());
    await this.store.transaction(async (tx) => {
      const account = await this.requireAccount(tx, input.accountId);
      const recordInput = {
        id,
        ownerId: this.ownerId,
        accountId: account.id,
        amount: Money.parse(input.amount, account.currency),
        occurredOn: LocalDate.parse(input.occurredOn),
        description: input.description,
        categoryId: input.categoryId ? CategoryId(input.categoryId) : null,
      };
      const transaction =
        input.kind === 'EXPENSE'
          ? Transaction.recordExpense(recordInput)
          : Transaction.recordIncome(recordInput);
      await this.write(tx, 'transaction', id, transactionToFields(transaction));
    });
    return id;
  }

  async updateTransaction(id: string, patch: UpdateTransactionInput): Promise<void> {
    await this.store.transaction(async (tx) => {
      const current = await this.requireLive(tx, 'transaction', id);
      const changes: Record<string, FieldValue> = {};
      let currency = current.fields['currency'];
      if (patch.accountId !== undefined) {
        const account = await this.requireAccount(tx, patch.accountId);
        changes['accountId'] = account.id;
        changes['currency'] = currency = account.currency;
      }
      if (patch.amount !== undefined) {
        changes['amountMinor'] = Money.parse(patch.amount, String(currency)).minorUnits.toString();
      }
      if (patch.occurredOn !== undefined) {
        changes['occurredOn'] = LocalDate.parse(patch.occurredOn).toString();
      }
      if (patch.description !== undefined) changes['description'] = patch.description;
      if (patch.categoryId !== undefined) changes['categoryId'] = patch.categoryId;
      // Normalize through the aggregate so stored values match what the domain builds.
      const merged = transactionFromFields(id, this.ownerId, { ...current.fields, ...changes });
      const normalized = transactionToFields(merged);
      await this.write(tx, 'transaction', id, pick(normalized, Object.keys(changes)));
    });
  }

  async voidTransaction(id: string): Promise<void> {
    await this.store.transaction(async (tx) => {
      const current = await this.requireLive(tx, 'transaction', id);
      transactionFromFields(id, this.ownerId, current.fields).void();
      await this.write(tx, 'transaction', id, { voided: true });
    });
  }

  async delete(entity: SyncedEntity, id: string): Promise<void> {
    await this.store.transaction(async (tx) => {
      await this.requireLive(tx, entity, id);
      await this.write(tx, entity, id, { [DELETED_FIELD]: true });
    });
  }

  async listAccounts(): Promise<Account[]> {
    return this.list('account', accountFromFields);
  }

  async listCategories(): Promise<Category[]> {
    return this.list('category', categoryFromFields);
  }

  async listTransactions(query: TransactionQuery = {}): Promise<Transaction[]> {
    const all = await this.list('transaction', transactionFromFields);
    return all
      .filter((tx) => {
        const day = tx.toSnapshot().occurredOn.toString();
        return (!query.from || day >= query.from) && (!query.to || day <= query.to);
      })
      .sort((a, b) => {
        const byDate = b
          .toSnapshot()
          .occurredOn.toString()
          .localeCompare(a.toSnapshot().occurredOn.toString());
        return byDate !== 0 ? byDate : b.id.localeCompare(a.id);
      });
  }

  async pendingChanges(): Promise<number> {
    return this.store.transaction((tx) => tx.countPending());
  }

  private async list<T>(
    entity: SyncedEntity,
    decode: (id: string, ownerId: UserId, fields: Fields) => T,
  ): Promise<T[]> {
    const entries = await this.store.transaction((tx) => tx.listRecords(entity));
    return entries
      .filter((entry) => !isDeleted(entry.record.fields))
      .map((entry) => decode(entry.id, this.ownerId, entry.record.fields));
  }

  private async write(
    tx: LocalUnitOfWork,
    entity: SyncedEntity,
    id: string,
    fields: Fields,
  ): Promise<void> {
    const hlc = await this.deviceClock.tick(tx);
    const current = (await tx.getRecord(entity, id)) ?? EMPTY_RECORD;
    const { record } = mergeChange(current, fields, hlc);
    assertValidRecord(entity, id, this.ownerId, record.fields);
    await tx.putRecord(entity, id, record);
    await tx.enqueue({ opId: this.ids.newId(), entity, id, fields, hlc });
  }

  private async requireLive(tx: LocalUnitOfWork, entity: SyncedEntity, id: string) {
    const record = await tx.getRecord(entity, id);
    if (record === null || isDeleted(record.fields)) {
      throw new DomainError('not_found', `${entity} ${id} does not exist`);
    }
    return record;
  }

  private async requireAccount(tx: LocalUnitOfWork, id: string): Promise<Account> {
    const record = await this.requireLive(tx, 'account', id);
    const account = accountFromFields(id, this.ownerId, record.fields);
    if (account.isArchived) {
      throw new DomainError('account_archived', 'Archived accounts cannot get new movements');
    }
    return account;
  }
}

function pick(fields: Fields, names: readonly string[]): Fields {
  return Object.fromEntries(names.map((name) => [name, fields[name] ?? null]));
}
