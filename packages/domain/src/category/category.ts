import { DomainError } from '../shared/domain-error.js';
import type { CategoryId, UserId } from '../shared/identifiers.js';

export type CategoryKind = 'EXPENSE' | 'INCOME';

export interface CategoryProps {
  readonly id: CategoryId;
  readonly ownerId: UserId;
  readonly name: string;
  readonly kind: CategoryKind;
  readonly parentId: CategoryId | null;
}

/** Two-level tree of categories, e.g. "Home > Groceries". */
export class Category {
  private constructor(private readonly props: CategoryProps) {}

  static create(input: CategoryProps): Category {
    const name = input.name.trim();
    if (name.length === 0) {
      throw new DomainError('invalid_category_name', 'Category name cannot be empty');
    }
    if (input.parentId === input.id) {
      throw new DomainError('invalid_category_parent', 'A category cannot be its own parent');
    }
    return new Category({ ...input, name });
  }

  get id(): CategoryId {
    return this.props.id;
  }

  get kind(): CategoryKind {
    return this.props.kind;
  }

  toSnapshot(): CategoryProps {
    return { ...this.props };
  }
}
