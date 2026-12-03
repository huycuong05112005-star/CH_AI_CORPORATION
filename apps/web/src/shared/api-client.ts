import { clientEnvSchema } from '@ch/config';
import type { ProblemDetails } from '@ch/contracts';

const parsedClientEnv = clientEnvSchema.parse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_APP_NAME: import.meta.env.VITE_APP_NAME
});

export const APP_CONFIG = {
  apiBaseUrl: parsedClientEnv.VITE_API_BASE_URL.replace(/\/$/, ''),
  appName: parsedClientEnv.VITE_APP_NAME
};

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem?: ProblemDetails
  ) {
    super(problem?.detail ?? `API request failed with status ${status}`);
    this.name = 'ApiClientError';
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${APP_CONFIG.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    }
  });

  const payload = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | ProblemDetails
    | null;

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      payload && 'status' in payload ? payload : undefined
    );
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload.data;
  }

  return payload as T;
}
