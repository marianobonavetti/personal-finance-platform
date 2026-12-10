import type { Transaction } from '@pfp/domain';
import { Money } from '@pfp/domain';
import { useEffect, useMemo, useState } from 'react';
import { useLedger } from '../../app/ledger-context.js';
import {
  formatDay,
  formatMoney,
  formatMonth,
  monthRange,
  shiftMonth,
  todayLocal,
} from '../../ui/format.js';
import { TransactionForm } from './TransactionForm.js';

export function TransactionsScreen() {
  const { ledger, revision, categories, accounts, write } = useLedger();
  const [month, setMonth] = useState(todayLocal().slice(0, 7));
  const [items, setItems] = useState<Transaction[]>([]);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void ledger.listTransactions(monthRange(month)).then((list) => {
      if (!cancelled) setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, [ledger, month, revision]);

  const categoryName = useMemo(
    () => new Map(categories.map((c) => [c.id as string, c.toSnapshot().name])),
    [categories],
  );
  const accountName = useMemo(
    () => new Map(accounts.map((a) => [a.id as string, a.toSnapshot().name])),
    [accounts],
  );

  const totals = useMemo(() => {
    const byCurrency = new Map<string, { expenses: Money; income: Money }>();
    for (const tx of items) {
      if (tx.isVoided) continue;
      const currency = tx.amount.currency;
      const current = byCurrency.get(currency) ?? {
        expenses: Money.zero(currency),
        income: Money.zero(currency),
      };
      byCurrency.set(
        currency,
        tx.kind === 'EXPENSE'
          ? { ...current, expenses: current.expenses.add(tx.amount) }
          : { ...current, income: current.income.add(tx.amount) },
      );
    }
    return [...byCurrency.entries()];
  }, [items]);

  const byDay = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const tx of items) {
      const day = tx.toSnapshot().occurredOn.toString();
      groups.set(day, [...(groups.get(day) ?? []), tx]);
    }
    return [...groups.entries()];
  }, [items]);

  if (editing) {
    return (
      <section>
        <button
          type="button"
          className="link"
          onClick={() => {
            setEditing(null);
          }}
        >
          ← Volver
        </button>
        <TransactionForm
          editing={editing}
          onDone={() => {
            setEditing(null);
          }}
        />
      </section>
    );
  }

  return (
    <section>
      <div className="month-nav">
        <button
          type="button"
          aria-label="Mes anterior"
          onClick={() => {
            setMonth(shiftMonth(month, -1));
          }}
        >
          ‹
        </button>
        <h2>{formatMonth(month)}</h2>
        <button
          type="button"
          aria-label="Mes siguiente"
          onClick={() => {
            setMonth(shiftMonth(month, 1));
          }}
        >
          ›
        </button>
      </div>

      {totals.length === 0 ? (
        <p className="empty">No hay movimientos este mes.</p>
      ) : (
        <div className="totals card">
          {totals.map(([currency, { expenses, income }]) => (
            <div key={currency} className="totals-row">
              <span>
                Gastos <strong className="expense">{formatMoney(expenses)}</strong>
              </span>
              <span>
                Ingresos <strong className="income">{formatMoney(income)}</strong>
              </span>
            </div>
          ))}
        </div>
      )}

      {byDay.map(([day, list]) => (
        <div key={day} className="day">
          <h3>{formatDay(day)}</h3>
          <ul className="list card">
            {list.map((tx) => {
              const s = tx.toSnapshot();
              return (
                <li key={tx.id} className={tx.isVoided ? 'voided' : ''}>
                  <button
                    type="button"
                    className="row"
                    onClick={() => {
                      if (!tx.isVoided) setEditing(tx);
                    }}
                  >
                    <span className="row-main">
                      <span>
                        {s.description || categoryName.get(s.categoryId ?? '') || 'Sin descripción'}
                      </span>
                      <small>
                        {[categoryName.get(s.categoryId ?? ''), accountName.get(s.accountId)]
                          .filter(Boolean)
                          .join(' · ')}
                        {tx.isVoided ? ' · anulado' : ''}
                      </small>
                    </span>
                    <span className={tx.kind === 'EXPENSE' ? 'expense' : 'income'}>
                      {formatMoney(tx.signedAmount())}
                    </span>
                  </button>
                  {confirming === tx.id ? (
                    <span className="row-actions">
                      <button
                        type="button"
                        className="danger"
                        onClick={() => {
                          setConfirming(null);
                          void write((l) => l.delete('transaction', tx.id));
                        }}
                      >
                        Sí, eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirming(null);
                        }}
                      >
                        Cancelar
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="link small"
                      onClick={() => {
                        setConfirming(tx.id);
                      }}
                    >
                      Eliminar
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
