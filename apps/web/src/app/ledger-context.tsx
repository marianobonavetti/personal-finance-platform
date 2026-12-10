import type { Ledger } from '@pfp/application';
import type { Account, Category } from '@pfp/domain';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { SyncScheduler, SyncState } from './sync-scheduler.js';

interface LedgerContextValue {
  readonly ledger: Ledger;
  readonly scheduler: SyncScheduler;
  readonly sync: SyncState;
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  readonly pending: number;
  /** Changes whenever local data changes, so screens can reload their queries. */
  readonly revision: string;
  /** Runs a write, refreshes the views and schedules a sync. */
  readonly write: <T>(action: (ledger: Ledger) => Promise<T>) => Promise<T>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function LedgerProvider({
  ledger,
  scheduler,
  children,
}: {
  readonly ledger: Ledger;
  readonly scheduler: SyncScheduler;
  readonly children: ReactNode;
}) {
  const [localRevision, setLocalRevision] = useState(0);
  const [sync, setSync] = useState(scheduler.current);
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [categories, setCategories] = useState<readonly Category[]>([]);
  const [pending, setPending] = useState(0);

  useEffect(() => scheduler.subscribe(setSync), [scheduler]);
  // Local writes and finished syncs (which may pull data from other devices).
  const revision = `${localRevision}:${sync.status}:${sync.lastSyncedAt ?? 0}`;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      ledger.listAccounts(),
      ledger.listCategories(),
      ledger.pendingChanges(),
    ]).then(([a, c, p]) => {
      if (cancelled) return;
      setAccounts(a);
      setCategories(c);
      setPending(p);
    });
    return () => {
      cancelled = true;
    };
  }, [ledger, revision]);

  const write = useCallback(
    async <T,>(action: (l: Ledger) => Promise<T>): Promise<T> => {
      const result = await action(ledger);
      setLocalRevision((r) => r + 1);
      scheduler.requestSoon();
      return result;
    },
    [ledger, scheduler],
  );

  const value = useMemo(
    () => ({ ledger, scheduler, sync, accounts, categories, pending, revision, write }),
    [ledger, scheduler, sync, accounts, categories, pending, revision, write],
  );
  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerContextValue {
  const value = useContext(LedgerContext);
  if (!value) throw new Error('useLedger must be used inside <LedgerProvider>');
  return value;
}
