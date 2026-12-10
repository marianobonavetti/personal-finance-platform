export type SqlParam = string | number | null;
export type SqlRow = Record<string, SqlParam>;

/**
 * Minimal async SQL access. The browser implementation forwards statements to the
 * SQLite worker; tests run SQLite in-process.
 */
export interface SqlDriver {
  run(sql: string, params?: readonly SqlParam[]): Promise<void>;
  all(sql: string, params?: readonly SqlParam[]): Promise<SqlRow[]>;
}
