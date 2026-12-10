import { useLedger } from '../app/ledger-context.js';

export function SyncBadge() {
  const { sync, pending, scheduler } = useLedger();
  const label =
    sync.status === 'syncing'
      ? 'Sincronizando…'
      : sync.status === 'offline'
        ? pending > 0
          ? `Sin conexión · ${pending} sin subir`
          : 'Sin conexión'
        : sync.status === 'error'
          ? 'Error al sincronizar'
          : pending > 0
            ? `${pending} sin subir`
            : 'Sincronizado';
  return (
    <button
      type="button"
      className={`sync-badge sync-badge--${sync.status}`}
      onClick={() => void scheduler.syncNow()}
      title="Sincronizar ahora"
    >
      {label}
    </button>
  );
}
