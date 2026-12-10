export interface HealthStatus {
  readonly status: 'ok';
  readonly version: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * The only door from the web app to the backend: the PWA never talks to
 * Supabase directly, it always goes through the BFF.
 */
export class ApiClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async health(signal?: AbortSignal): Promise<HealthStatus> {
    return this.get<HealthStatus>('/health', signal);
  }

  private async get<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await this.fetchFn(`${this.baseUrl}${path}`, signal ? { signal } : {});
    if (!response.ok) {
      throw new ApiError(response.status, `GET ${path} failed with ${response.status}`);
    }
    return (await response.json()) as T;
  }
}
