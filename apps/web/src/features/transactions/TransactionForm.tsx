import { DomainError, type Transaction, type TransactionKind } from '@pfp/domain';
import { useState, type SyntheticEvent } from 'react';
import { useLedger } from '../../app/ledger-context.js';
import { normalizeAmountInput, todayLocal } from '../../ui/format.js';
import { describeError } from '../../ui/errors.js';

interface Props {
  /** When given, the form edits this movement instead of creating one. */
  readonly editing?: Transaction;
  readonly onDone: () => void;
}

export function TransactionForm({ editing, onDone }: Props) {
  const { accounts, categories, write } = useLedger();
  const openAccounts = accounts.filter((a) => !a.isArchived);
  const snapshot = editing?.toSnapshot();

  const [kind, setKind] = useState<TransactionKind>(snapshot?.kind ?? 'EXPENSE');
  const [amount, setAmount] = useState(
    snapshot ? snapshot.amount.toDecimalString().replace('.', ',') : '',
  );
  const [chosenAccountId, setAccountId] = useState<string>(snapshot?.accountId ?? '');
  // Accounts can appear after the first render (first sync, starter data).
  const accountId = chosenAccountId || openAccounts[0]?.id || '';
  const [categoryId, setCategoryId] = useState<string>(snapshot?.categoryId ?? '');
  const [occurredOn, setOccurredOn] = useState(snapshot?.occurredOn.toString() ?? todayLocal());
  const [description, setDescription] = useState(snapshot?.description ?? '');
  const [error, setError] = useState<string | null>(null);

  const kindCategories = categories.filter((c) => c.kind === kind);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setError(null);
    const values = {
      accountId,
      amount: normalizeAmountInput(amount),
      occurredOn,
      description,
      categoryId: categoryId || null,
    };
    try {
      await write(async (ledger) => {
        if (editing) await ledger.updateTransaction(editing.id, values);
        else await ledger.recordTransaction({ ...values, kind });
      });
      if (!editing) {
        setAmount('');
        setDescription('');
      }
      onDone();
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      setError(describeError(err));
    }
  }

  if (openAccounts.length === 0) {
    return <p className="card">Primero creá una cuenta en la pestaña Cuentas.</p>;
  }

  return (
    <form className="card form" onSubmit={(e) => void submit(e)}>
      {editing ? null : (
        <div className="segmented" role="radiogroup" aria-label="Tipo">
          {(['EXPENSE', 'INCOME'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={kind === option}
              className={kind === option ? 'active' : ''}
              onClick={() => {
                setKind(option);
                setCategoryId('');
              }}
            >
              {option === 'EXPENSE' ? 'Gasto' : 'Ingreso'}
            </button>
          ))}
        </div>
      )}
      <label>
        Monto
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          required
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
          }}
          className="amount"
        />
      </label>
      <label>
        Descripción
        <input
          maxLength={200}
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
          }}
        />
      </label>
      <label>
        Categoría
        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
          }}
        >
          <option value="">Sin categoría</option>
          {kindCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.toSnapshot().name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cuenta
        <select
          value={accountId}
          onChange={(e) => {
            setAccountId(e.target.value);
          }}
        >
          {openAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.toSnapshot().name} ({a.currency})
            </option>
          ))}
        </select>
      </label>
      <label>
        Fecha
        <input
          type="date"
          required
          value={occurredOn}
          onChange={(e) => {
            setOccurredOn(e.target.value);
          }}
        />
      </label>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="primary">
        {editing ? 'Guardar cambios' : 'Guardar'}
      </button>
    </form>
  );
}
