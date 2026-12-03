import { clientEnvSchema } from '@ch/config';
import type {
  AuthSessionResponse,
  PaginationMeta,
  ProblemDetails
} from '@ch/contracts';
import { useAuthStore } from './auth-store.js';

const parsedClientEnv = clientEnvSchema.parse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_APP_NAME: import.meta.env.VITE_APP_NAME
});

export const APP_CONFIG = {
  apiBaseUrl: parsedClientEnv.VITE_API_BASE_URL.replace(/\/$/, ''),
  appName: parsedClientEnv.VITE_APP_NAME
};

export const CSRF_COOKIE_NAME = 'ch_csrf';

export function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const part of cookies) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem?: ProblemDetails
  ) {
    super(problem?.detail ?? `API request failed with status ${status}`);
    this.name = 'ApiClientError';
  }
}

interface EnvelopeSuccess<T> {
  success: true;
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
    pagination?: PaginationMeta;
  };
}

let inFlightRefresh: Promise<AuthSessionResponse | null> | null = null;

export async function refreshAuthSession(): Promise<AuthSessionResponse | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    const csrfToken = getCookieValue(CSRF_COOKIE_NAME);
    if (!csrfToken) {
      useAuthStore.getState().clearSession();
      return null;
    }

    try {
      const response = await fetch(`${APP_CONFIG.apiBaseUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        }
      });

      if (!response.ok) {
        useAuthStore.getState().clearSession();
        return null;
      }

      const payload = (await response.json()) as EnvelopeSuccess<AuthSessionResponse>;
      useAuthStore.getState().setSession(payload.data);
      return payload.data;
    } catch {
      useAuthStore.getState().clearSession();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function hydrateAuthSession(): Promise<AuthSessionResponse | null> {
  const { status, accessToken } = useAuthStore.getState();
  if (status === 'authenticated' && accessToken) {
    return null;
  }
  return refreshAuthSession();
}

async function rawRequest<T>(
  path: string,
  init?: RequestInit,
  allowRetry = true
): Promise<EnvelopeSuccess<T>> {
  const url = `${APP_CONFIG.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers(init?.headers ?? {});
  if (
    !headers.has('Content-Type') &&
    init?.body !== undefined &&
    !(init.body instanceof FormData)
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const token = useAuthStore.getState().accessToken;
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const csrfToken = getCookieValue(CSRF_COOKIE_NAME);
  if (csrfToken && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers
  });

  if (
    response.status === 401 &&
    allowRetry &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh')
  ) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.accessToken) {
      const retryHeaders = new Headers(init?.headers ?? {});
      if (
        !retryHeaders.has('Content-Type') &&
        init?.body !== undefined &&
        !(init.body instanceof FormData)
      ) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      retryHeaders.set('Authorization', `Bearer ${refreshed.accessToken}`);
      const nextCsrf = getCookieValue(CSRF_COOKIE_NAME);
      if (nextCsrf) {
        retryHeaders.set('X-CSRF-Token', nextCsrf);
      }

      const retryRes = await fetch(url, {
        ...init,
        credentials: 'include',
        headers: retryHeaders
      });
      const retryPayload = (await retryRes.json().catch(() => null)) as
        | EnvelopeSuccess<T>
        | ProblemDetails
        | null;

      if (!retryRes.ok) {
        throw new ApiClientError(
          retryRes.status,
          retryPayload && 'status' in retryPayload ? retryPayload : undefined
        );
      }
      return retryPayload as EnvelopeSuccess<T>;
    }
  }

  const payload = (await response.json().catch(() => null)) as
    | EnvelopeSuccess<T>
    | ProblemDetails
    | null;

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      payload && 'status' in payload ? payload : undefined
    );
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload;
  }

  return {
    success: true,
    data: payload as T,
    meta: { requestId: 'client', timestamp: new Date().toISOString() }
  };
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const envelope = await rawRequest<T>(path, init, true);
  return envelope.data;
}

export async function apiFetchPaginated<T>(
  path: string,
  init?: RequestInit
): Promise<{ items: T[]; pagination: PaginationMeta }> {
  const envelope = await rawRequest<T[]>(path, init, true);
  return {
    items: envelope.data,
    pagination: envelope.meta.pagination ?? {
      page: 1,
      limit: envelope.data.length || 20,
      totalElements: envelope.data.length,
      totalPages: 1
    }
  };
}

export function getApiErrorMessage(error: unknown, fallback = 'Operation failed'): string {
  if (error instanceof ApiClientError) {
    return error.problem?.detail ?? error.message ?? fallback;
  }
  if (error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

export async function apiUploadFile<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append('file', file);
  const envelope = await rawRequest<T>(path, { method: 'POST', body: form }, true);
  return envelope.data;
}

export async function apiFetchBlob(path: string): Promise<Blob> {
  const url = `${APP_CONFIG.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const makeRequest = async (token: string | null) => {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const csrf = getCookieValue(CSRF_COOKIE_NAME);
    if (csrf) headers.set('X-CSRF-Token', csrf);
    return fetch(url, { credentials: 'include', headers });
  };

  let response = await makeRequest(useAuthStore.getState().accessToken);
  if (response.status === 401) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.accessToken) {
      response = await makeRequest(refreshed.accessToken);
    }
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as ProblemDetails | null;
    throw new ApiClientError(response.status, payload ?? undefined);
  }
  return response.blob();
}
