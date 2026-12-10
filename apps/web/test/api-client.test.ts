import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from '../src/api/api-client.js';

function respondWith(body: unknown, status = 200) {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
}

describe('ApiClient', () => {
  it('reads the BFF health status', async () => {
    const fetchFn = respondWith({ status: 'ok', version: '1.2.3' });
    const api = new ApiClient('https://api.example.com/', fetchFn);
    await expect(api.health()).resolves.toEqual({ status: 'ok', version: '1.2.3' });
    expect(fetchFn).toHaveBeenCalledWith('https://api.example.com/health', {});
  });

  it('turns HTTP errors into ApiError', async () => {
    const api = new ApiClient('https://api.example.com', respondWith({}, 503));
    await expect(api.health()).rejects.toEqual(expect.any(ApiError));
  });
});
