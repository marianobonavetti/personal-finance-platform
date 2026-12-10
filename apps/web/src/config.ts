/** Build-time configuration. Only public values belong here. */
export const config = {
  apiUrl: (import.meta.env['VITE_API_URL'] as string | undefined) ?? 'http://localhost:8787',
} as const;
