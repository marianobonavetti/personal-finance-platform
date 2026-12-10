import type { SqlDriver, SqlParam, SqlRow } from './sql-driver.js';
import type { WorkerRequest, WorkerResponse } from './worker-protocol.js';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** SqlDriver that talks to the SQLite worker through postMessage. */
export class WorkerSqlDriver implements SqlDriver {
  private nextId = 0;
  private readonly pending = new Map<number, (response: WorkerResponse) => void>();

  private constructor(
    private readonly worker: Worker,
    /** False when the browser could not give us persistent storage. */
    public persistent = true,
  ) {
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      this.pending.get(event.data.id)?.(event.data);
      this.pending.delete(event.data.id);
    };
  }

  static async open(databaseName: string): Promise<WorkerSqlDriver> {
    const worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module' });
    const driver = new WorkerSqlDriver(worker);
    const response = await driver.send({ type: 'open', name: databaseName });
    driver.persistent = response.persistent ?? false;
    return driver;
  }

  async run(sql: string, params: readonly SqlParam[] = []): Promise<void> {
    await this.send({ type: 'run', sql, params });
  }

  async all(sql: string, params: readonly SqlParam[] = []): Promise<SqlRow[]> {
    return (await this.send({ type: 'all', sql, params })).rows ?? [];
  }

  close(): void {
    this.worker.terminate();
  }

  private send(
    request: DistributiveOmit<WorkerRequest, 'id'>,
  ): Promise<Extract<WorkerResponse, { ok: true }>> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, (response) => {
        if (response.ok) resolve(response);
        else reject(new Error(response.error));
      });
      this.worker.postMessage({ ...request, id });
    });
  }
}
