const DEFAULT_LOCAL_API_BASE = 'http://localhost:3001';
const API_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getConfiguredApiBaseUrl(): string | undefined {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return configured?.trim().replace(/\/$/, '') || undefined;
}

export function getApiBaseUrl(): string {
  const trimmed = getConfiguredApiBaseUrl();

  if (trimmed) {
    return trimmed;
  }

  if (import.meta.env.DEV) {
    return DEFAULT_LOCAL_API_BASE;
  }

  throw new Error('VITE_API_BASE_URL is required in production.');
}

function normalizePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

export function buildApiUrl(path: string): string {
  return `${getApiBaseUrl()}${normalizePath(path)}`;
}

async function readErrorMessage(
  response: Response,
  signal: AbortSignal,
): Promise<string | null> {
  const contentType = response.headers.get('content-type') || '';

  if (!contentType.includes('application/json')) {
    return null;
  }

  try {
    const body = await response.json();
    if (body && typeof body === 'object' && 'error' in body) {
      const error = (body as { error?: unknown }).error;
      return typeof error === 'string' ? error : null;
    }
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }

  return null;
}

export async function apiFetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  if (init?.signal?.aborted) {
    throw init.signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;

  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_TIMEOUT_MS);

  const abortFromCaller = () => controller.abort(init?.signal?.reason);
  init?.signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    const response = await fetch(buildApiUrl(path), {
      ...init,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorMessage = await readErrorMessage(response, controller.signal);
      throw new ApiError(errorMessage || `Request failed with status ${response.status}`, response.status);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return await response.json() as T;
  } catch (error) {
    if (timedOut) {
      throw new Error('The request timed out. Please try again.');
    }

    throw error;
  } finally {
    window.clearTimeout(timeout);
    init?.signal?.removeEventListener('abort', abortFromCaller);
  }
}
