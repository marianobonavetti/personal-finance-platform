import { DomainError } from '../shared/domain-error.js';
import type { AccountId, UserId } from '../shared/identifiers.js';
import type { CurrencyCode } from '../money/currency.js';

export const ACCOUNT_TYPES = [
  'CASH',
  'BANK',
  'CREDIT_CARD',
  'BROKER',
  'EXCHANGE',
  'WALLET',
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface AccountProps {
  readonly id: AccountId;
  readonly ownerId: UserId;
  readonly name: string;
  readonly type: AccountType;
  readonly currency: CurrencyCode;
  readonly institution: string | null;
  readonly archived: boolean;
}

/**
 * A place where money lives: a wallet with cash, a bank account, a credit card.
 */
export class Account {
  private constructor(private readonly props: AccountProps) {}

  static open(input: Omit<AccountProps, 'archived' | 'institution'> & { institution?: string }) {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new DomainError('invalid_account_name', 'Account name cannot be empty');
    }
    return new Account({ ...input, name, institution: input.institution ?? null, archived: false });
  }

  static restore(props: AccountProps): Account {
    return new Account(props);
  }

  get id(): AccountId {
    return this.props.id;
  }

  get ownerId(): UserId {
    return this.props.ownerId;
  }

  get currency(): CurrencyCode {
    return this.props.currency;
  }

  get isArchived(): boolean {
    return this.props.archived;
  }

  archive(): Account {
    return new Account({ ...this.props, archived: true });
  }

  toSnapshot(): AccountProps {
    return { ...this.props };
  }
}
