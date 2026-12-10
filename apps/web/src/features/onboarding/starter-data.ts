import type { Ledger } from '@pfp/application';

const EXPENSE_CATEGORIES = [
  'Supermercado',
  'Comida afuera',
  'Transporte',
  'Servicios',
  'Alquiler y expensas',
  'Salud',
  'Ocio',
  'Ropa',
  'Educación',
  'Otros',
];
const INCOME_CATEGORIES = ['Sueldo', 'Otros ingresos'];

/** Creates a cash account and a basic set of categories for a new user. */
export async function createStarterData(ledger: Ledger): Promise<void> {
  await ledger.openAccount({ name: 'Efectivo', type: 'CASH', currency: 'ARS' });
  for (const name of EXPENSE_CATEGORIES) {
    await ledger.createCategory({ name, kind: 'EXPENSE' });
  }
  for (const name of INCOME_CATEGORIES) {
    await ledger.createCategory({ name, kind: 'INCOME' });
  }
}
