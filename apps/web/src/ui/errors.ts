import type { DomainError } from '@pfp/domain';

const MESSAGES: Record<string, string> = {
  invalid_amount: 'Revisá el monto: tiene que ser mayor a cero y con hasta 2 decimales.',
  invalid_date: 'La fecha no es válida.',
  invalid_description: 'La descripción es demasiado larga.',
  invalid_account_name: 'La cuenta necesita un nombre.',
  invalid_category_name: 'La categoría necesita un nombre.',
  account_archived: 'Esa cuenta está archivada.',
  not_found: 'No se encontró el registro (¿lo borraste en otro dispositivo?).',
  transaction_voided: 'El movimiento está anulado y no se puede modificar.',
};

/** Spanish message for a domain rule violation. */
export function describeError(error: DomainError): string {
  return MESSAGES[error.code] ?? error.message;
}

/** Spanish description of a change the server rejected. */
export function describeRejection(code: string | undefined): string {
  if (code === 'invalid_reference') return 'apuntaba a una cuenta o categoría que no existe';
  if (code === 'clock_skew') return 'la hora del celular está adelantada';
  return code ? (MESSAGES[code] ?? code) : 'motivo desconocido';
}
