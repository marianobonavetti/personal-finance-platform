import type { SqlParam, SqlRow } from './sql-driver.js';

export type WorkerRequest =
  | { readonly id: number; readonly type: 'open'; readonly name: string }
  | {
      readonly id: number;
      readonly type: 'run' | 'all';
      readonly sql: string;
      readonly params: readonly SqlParam[];
    };

export type WorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly rows?: SqlRow[];
      readonly persistent?: boolean;
    }
  | { readonly id: number; readonly ok: false; readonly error: string };
