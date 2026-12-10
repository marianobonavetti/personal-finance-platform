import type { ApiClient } from '../api/api-client.js';
import { useApiStatus, type ApiStatus } from './use-api-status.js';

const STATUS_LABEL: Record<ApiStatus['state'], string> = {
  checking: 'Verificando conexión…',
  online: 'Conectado al servidor',
  offline: 'Sin conexión: lo que cargues se sincroniza después',
};

export function App({ api }: { readonly api: ApiClient }) {
  const status = useApiStatus(api);

  return (
    <main className="app">
      <header>
        <h1>Finanzas</h1>
        <p className={`status status--${status.state}`} role="status">
          {STATUS_LABEL[status.state]}
          {status.state === 'online' ? ` (v${status.version})` : null}
        </p>
      </header>
      <section className="placeholder">
        <p>Acá vas a cargar tus gastos, incluso sin señal.</p>
      </section>
    </main>
  );
}
