import { DomainError, type CategoryKind } from '@pfp/domain';
import { useState, type SyntheticEvent } from 'react';
import { useLedger } from '../../app/ledger-context.js';
import { describeError } from '../../ui/errors.js';

export function CategoriesScreen() {
  const { categories, write } = useLedger();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('EXPENSE');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setError(null);
    try {
      await write((l) => l.createCategory({ name, kind }));
      setName('');
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      setError(describeError(err));
    }
  }

  const groups: [CategoryKind, string][] = [
    ['EXPENSE', 'Gastos'],
    ['INCOME', 'Ingresos'],
  ];

  return (
    <section>
      <h2>Categorías</h2>
      {groups.map(([groupKind, label]) => (
        <div key={groupKind}>
          <h3>{label}</h3>
          <ul className="list card">
            {categories
              .filter((c) => c.kind === groupKind)
              .sort((a, b) => a.toSnapshot().name.localeCompare(b.toSnapshot().name, 'es'))
              .map((category) => (
                <li key={category.id}>
                  <span className="row-main">{category.toSnapshot().name}</span>
                  <button
                    type="button"
                    className="link small"
                    onClick={() => {
                      void write((l) => l.delete('category', category.id));
                    }}
                  >
                    Eliminar
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}

      <h3>Nueva categoría</h3>
      <form className="card form" onSubmit={(e) => void submit(e)}>
        <label>
          Nombre
          <input
            required
            maxLength={60}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </label>
        <label>
          Tipo
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as CategoryKind);
            }}
          >
            <option value="EXPENSE">Gasto</option>
            <option value="INCOME">Ingreso</option>
          </select>
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="primary">
          Crear categoría
        </button>
      </form>
    </section>
  );
}
