import { useLedger } from '../../app/ledger-context.js';
import { createStarterData } from './starter-data.js';

/** Offered while the user has no accounts and no categories at all. */
export function StarterPrompt() {
  const { accounts, categories, sync, write } = useLedger();
  // Wait for the first sync so a second device does not create duplicates.
  if (accounts.length > 0 || categories.length > 0 || sync.lastSyncedAt === null) return null;
  return (
    <div className="card notice">
      <p>Para arrancar, puedo crear una cuenta de efectivo y categorías comunes.</p>
      <button type="button" className="primary" onClick={() => void write(createStarterData)}>
        Crear cuenta y categorías sugeridas
      </button>
    </div>
  );
}
