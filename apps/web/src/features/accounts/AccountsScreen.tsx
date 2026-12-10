import { ACCOUNT_TYPES, DomainError, type AccountType } from '@pfp/domain';
import { useState, type SyntheticEvent } from 'react';
import { useLedger } from '../../app/ledger-context.js';
import { describeError } from '../../ui/errors.js';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  CASH: 'Efectivo',
  BANK: 'Banco',
  CREDIT_CARD: 'Tarjeta de crédito',
  BROKER: 'Broker',
  EXCHANGE: 'Exchange cripto',
  WALLET: 'Billetera virtual',
};

const CURRENCIES = ['ARS', 'USD', 'USDT', 'BTC'] as const;

export function AccountsScreen() {
  const { accounts, write } = useLedger();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('CASH');
  const [currency, setCurrency] = useState<string>('ARS');
  const [institution, setInstitution] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setError(null);
    try {
      await write((l) =>
        l.openAccount({ name, type, currency, ...(institution.trim() ? { institution } : {}) }),
      );
      setName('');
      setInstitution('');
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      setError(describeError(err));
    }
  }

  return (
    <section>
      <h2>Cuentas</h2>
      <ul className="list card">
        {accounts.length === 0 ? <li className="empty">Todavía no hay cuentas.</li> : null}
        {accounts.map((account) => {
          const s = account.toSnapshot();
          return (
            <li key={account.id} className={account.isArchived ? 'voided' : ''}>
              <span className="row-main">
                <span>{s.name}</span>
                <small>
                  {ACCOUNT_TYPE_LABELS[s.type]} · {s.currency}
                  {s.institution ? ` · ${s.institution}` : ''}
                  {account.isArchived ? ' · archivada' : ''}
                </small>
              </span>
              {account.isArchived ? null : (
                <button
                  type="button"
                  className="link small"
                  onClick={() => {
                    void write((l) => l.archiveAccount(account.id));
                  }}
                >
                  Archivar
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <h3>Nueva cuenta</h3>
      <form className="card form" onSubmit={(e) => void submit(e)}>
        <label>
          Nombre
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </label>
        <label>
          Tipo
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as AccountType);
            }}
          >
            {ACCOUNT_TYPES.map((t) => (
              <option key={t} value={t}>
                {ACCOUNT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Moneda
          <select
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
            }}
          >
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Entidad (opcional)
          <input
            maxLength={100}
            placeholder="Banco Provincia"
            value={institution}
            onChange={(e) => {
              setInstitution(e.target.value);
            }}
          />
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="primary">
          Crear cuenta
        </button>
      </form>
    </section>
  );
}
