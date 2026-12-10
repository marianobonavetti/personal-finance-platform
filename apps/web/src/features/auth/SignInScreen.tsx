import { useState, type SyntheticEvent } from 'react';
import { ApiError, type BffClient } from '../../infrastructure/http/bff-client.js';

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Email o contraseña incorrectos.',
  rate_limited: 'Demasiados intentos. Esperá unos minutos.',
};

export function SignInScreen({ api }: { readonly api: BffClient }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.signIn(email.trim(), password);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? (MESSAGES[err.code] ?? 'No se pudo iniciar sesión.')
          : 'Sin conexión. Para entrar la primera vez necesitás internet.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app sign-in">
      <h1>Finanzas</h1>
      <form className="card form" onSubmit={(e) => void submit(e)}>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
            }}
          />
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
