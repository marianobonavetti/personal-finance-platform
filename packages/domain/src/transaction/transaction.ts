import { DomainError } from '../shared/domain-error.js';
import type { AccountId, CategoryId, TransactionId, UserId } from '../shared/identifiers.js';
import type { LocalDate } from '../shared/local-date.js';
import type { Money } from '../money/money.js';

export const TRANSACTION_KINDS = ['EXPENSE', 'INCOME'] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

export const TRANSACTION_SOURCES = ['MANUAL', 'IMPORT'] as const;
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

const MAX_DESCRIPTION_LENGTH = 200;

export interface TransactionProps {
  readonly id: TransactionId;
  readonly ownerId: UserId;
  readonly accountId: AccountId;
  readonly kind: TransactionKind;
  /** Always positive: the direction is given by `kind`. */
  readonly amount: Money;
  readonly occurredOn: LocalDate;
  readonly description: string;
  readonly categoryId: CategoryId | null;
  readonly source: TransactionSource;
  readonly voided: boolean;
}

export interface RecordTransactionInput {
  readonly id: TransactionId;
  readonly ownerId: UserId;
  readonly accountId: AccountId;
  readonly amount: Money;
  readonly occurredOn: LocalDate;
  readonly description: string;
  readonly categoryId?: CategoryId | null;
  readonly source?: TransactionSource;
}

/**
 * A single movement of money in or out of an account.
 * Transfers and installments will be modelled on top of this in later phases.
 */
export class Transaction {
  private constructor(private readonly props: TransactionProps) {}

  static recordExpense(input: RecordTransactionInput): Transaction {
    return Transaction.record('EXPENSE', input);
  }

  static recordIncome(input: RecordTransactionInput): Transaction {
    return Transaction.record('INCOME', input);
  }

  /** Rebuilds an aggregate from persistence without re-running creation rules. */
  static restore(props: TransactionProps): Transaction {
    return new Transaction(props);
  }

  private static record(kind: TransactionKind, input: RecordTransactionInput): Transaction {
    if (!input.amount.isPositive()) {
      throw new DomainError('invalid_amount', 'Transaction amount must be greater than zero');
    }
    return new Transaction({
      id: input.id,
      ownerId: input.ownerId,
      accountId: input.accountId,
      kind,
      amount: input.amount,
      occurredOn: input.occurredOn,
      description: normalizeDescription(input.description),
      categoryId: input.categoryId ?? null,
      source: input.source ?? 'MANUAL',
      voided: false,
    });
  }

  get id(): TransactionId {
    return this.props.id;
  }

  get ownerId(): UserId {
    return this.props.ownerId;
  }

  get kind(): TransactionKind {
    return this.props.kind;
  }

  get amount(): Money {
    return this.props.amount;
  }

  get isVoided(): boolean {
    return this.props.voided;
  }

  /** Amount with sign applied: negative for expenses, positive for income. */
  signedAmount(): Money {
    return this.props.kind === 'EXPENSE' ? this.props.amount.negate() : this.props.amount;
  }

  categorize(categoryId: CategoryId | null): Transaction {
    this.assertNotVoided();
    return new Transaction({ ...this.props, categoryId });
  }

  void(): Transaction {
    this.assertNotVoided();
    return new Transaction({ ...this.props, voided: true });
  }

  toSnapshot(): TransactionProps {
    return { ...this.props };
  }

  private assertNotVoided(): void {
    if (this.props.voided) {
      throw new DomainError('transaction_voided', 'A voided transaction cannot be changed');
    }
  }
}

function normalizeDescription(raw: string): string {
  const description = raw.trim().replace(/\s+/g, ' ');
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new DomainError(
      'invalid_description',
      `Description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters`,
    );
  }
  return description;
}
