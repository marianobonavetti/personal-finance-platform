import type { Session } from '@pfp/sync-protocol';
import { useEffect, useState } from 'react';
import { AccountsScreen } from '../features/accounts/AccountsScreen.js';
import { SignInScreen } from '../features/auth/SignInScreen.js';
import { CategoriesScreen } from '../features/categories/CategoriesScreen.js';
import { StarterPrompt } from '../features/onboarding/StarterPrompt.js';
import { TransactionForm } from '../features/transactions/TransactionForm.js';
import { TransactionsScreen } from '../features/transactions/TransactionsScreen.js';
import type { BffClient } from '../infrastructure/http/bff-client.js';
import { describeRejection } from '../ui/errors.js';
import { SyncBadge } from '../ui/SyncBadge.js';
import { LedgerProvider, useLedger } from './ledger-context.js';
import { openUserServices, type UserServices } from './services.js';
import { SyncScheduler } from './sync-scheduler.js';

type Tab = 'new' | 'movements' | 'accounts' | 'categories';

const TABS: [Tab, string][] = [
  ['new', 'Cargar'],
  ['movements', 'Movimientos'],
  ['accounts', 'Cuentas'],
  ['categories', 'Categorías'],
];

export function App({ api }: { readonly api: BffClient }) {
  const [session, setSession] = useState<Session | null>(api.session);
  useEffect(() => api.onSessionChange(setSession), [api]);

  if (!session) return <SignInScreen api={api} />;
  return <SignedIn key={session.user.id} api={api} userId={session.user.id} />;
}

function SignedIn({ api, userId }: { readonly api: BffClient; readonly userId: string }) {
  const [services, setServices] = useState<{ user: UserServices; scheduler: SyncScheduler } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let opened: { user: UserServices; scheduler: SyncScheduler } | null = null;
    const onOnline = () => void opened?.scheduler.syncNow();

    openUserServices(userId, api).then(
      (user) => {
        const scheduler = new SyncScheduler(user.engine);
        opened = { user, scheduler };
        if (disposed) {
          user.close();
          return;
        }
        scheduler.start();
        window.addEventListener('online', onOnline);
        setServices(opened);
      },
      (error: unknown) => {
        console.error('Could not open the local database', error);
        setFailed(true);
      },
    );
    return () => {
      disposed = true;
      window.removeEventListener('online', onOnline);
      opened?.scheduler.stop();
      opened?.user.close();
    };
  }, [api, userId]);

  if (failed) return <p className="app error">No se pudo abrir la base local del dispositivo.</p>;
  if (!services) return <p className="app">Abriendo…</p>;

  return (
    <LedgerProvider ledger={services.user.ledger} scheduler={services.scheduler}>
      <Shell api={api} persistent={services.user.persistent} />
    </LedgerProvider>
  );
}

function Shell({ api, persistent }: { readonly api: BffClient; readonly persistent: boolean }) {
  const [tab, setTab] = useState<Tab>('new');
  const [saved, setSaved] = useState(false);
  const { sync, scheduler } = useLedger();

  return (
    <div className="app">
      <header className="top">
        <h1>Finanzas</h1>
        <SyncBadge />
      </header>

      {persistent ? null : (
        <p className="card notice">
          Este navegador no permite guardar datos de forma permanente: subí los cambios antes de
          cerrar la app.
        </p>
      )}
      {sync.rejected.length > 0 ? (
        <div className="card notice error">
          <p>El servidor rechazó {sync.rejected.length} cambio(s):</p>
          <ul>
            {sync.rejected.slice(0, 3).map((r) => (
              <li key={r.opId}>{describeRejection(r.code)}</li>
            ))}
          </ul>
          <button
            type="button"
            className="link"
            onClick={() => {
              scheduler.dismissRejected();
            }}
          >
            Entendido
          </button>
        </div>
      ) : null}
      <StarterPrompt />

      <main>
        {tab === 'new' ? (
          <section>
            <h2>Cargar movimiento</h2>
            {saved ? (
              <p className="toast" role="status">
                Guardado ✓
              </p>
            ) : null}
            <TransactionForm
              onDone={() => {
                setSaved(true);
                setTimeout(() => {
                  setSaved(false);
                }, 2000);
              }}
            />
          </section>
        ) : null}
        {tab === 'movements' ? <TransactionsScreen /> : null}
        {tab === 'accounts' ? <AccountsScreen /> : null}
        {tab === 'categories' ? <CategoriesScreen /> : null}
      </main>

      <footer className="sign-out">
        <button type="button" className="link small" onClick={() => void api.signOut()}>
          Cerrar sesión
        </button>
      </footer>

      <nav className="tabs" aria-label="Secciones">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? 'active' : ''}
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => {
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
