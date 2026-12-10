import { useEffect, useState } from 'react';
import type { ApiClient } from '../api/api-client.js';

export type ApiStatus =
  | { readonly state: 'checking' }
  | { readonly state: 'online'; readonly version: string }
  | { readonly state: 'offline' };

/** Polls the BFF health endpoint and reacts to the browser going on/offline. */
export function useApiStatus(api: ApiClient): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>({ state: 'checking' });

  useEffect(() => {
    const controller = new AbortController();
    const check = () => {
      api
        .health(controller.signal)
        .then((health) => {
          setStatus({ state: 'online', version: health.version });
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus({ state: 'offline' });
        });
    };
    check();
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    return () => {
      controller.abort();
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
    };
  }, [api]);

  return status;
}
