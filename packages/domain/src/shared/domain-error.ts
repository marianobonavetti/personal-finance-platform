/**
 * Base error for every rule violation raised by the domain.
 * `code` is stable and safe to expose to clients; `message` is for humans.
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
