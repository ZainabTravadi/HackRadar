import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';

import type { RawResponseSnapshot } from './types';

export interface FetchOptions {
  url: string;
  method?: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  timeoutMs?: number;
  etag?: string;
  lastModified?: string;
  retryAfterMs?: number;
  signal?: AbortSignal;
}

export interface ConditionalFetchResult {
  snapshot: RawResponseSnapshot;
  notModified: boolean;
}

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 5000;
const MAX_RETRY_AFTER_MS = 30_000;

export class FetchRetryError extends Error {}

export class CircuitBreakerOpenError extends Error {
  constructor(public readonly source: string) {
    super(`Circuit breaker is open for source: ${source}`);
    this.name = 'CircuitBreakerOpenError';
  }
}

export class SourceCircuitBreaker {
  private readonly states = new Map<string, { failures: number; openedAt: number | null; probeInFlight: boolean }>();

  constructor(
    private readonly failureThreshold = 5,
    private readonly cooldownMs = 60_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  beforeRequest(source: string): void {
    const entry = this.states.get(source);
    if (!entry || entry.openedAt === null) return;
    if (this.now() - entry.openedAt < this.cooldownMs) {
      throw new CircuitBreakerOpenError(source);
    }
    if (entry.probeInFlight) throw new CircuitBreakerOpenError(source);
    entry.probeInFlight = true;
  }

  recordSuccess(source: string): void {
    this.states.delete(source);
  }

  abandonProbe(source: string): void {
    const entry = this.states.get(source);
    if (entry) entry.probeInFlight = false;
  }

  recordFailure(source: string): void {
    const entry = this.states.get(source) ?? { failures: 0, openedAt: null, probeInFlight: false };
    const isHalfOpenProbe = entry.openedAt !== null && this.now() - entry.openedAt >= this.cooldownMs;
    const failures = isHalfOpenProbe ? this.failureThreshold : entry.failures + 1;
    const openedAt = failures >= this.failureThreshold ? this.now() : null;
    this.states.set(source, { failures, openedAt, probeInFlight: false });
  }

  getState(source: string): 'closed' | 'open' | 'half_open' {
    const entry = this.states.get(source);
    if (!entry || entry.openedAt === null) return 'closed';
    return this.now() - entry.openedAt < this.cooldownMs ? 'open' : 'half_open';
  }
}

export class HttpStatusRetryError extends FetchRetryError {
  constructor(status: number) {
    super(`HTTP ${status} after ${MAX_ATTEMPTS} attempts`);
    this.name = 'HttpStatusRetryError';
  }
}

type AxiosRequest = (config: AxiosRequestConfig) => Promise<AxiosResponse>;
type Delay = (ms: number, signal?: AbortSignal) => Promise<void>;

export class Fetcher {
  constructor(
    private readonly request: AxiosRequest = (config) => axios.request(config),
    private readonly delay: Delay = (ms, signal) => new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(new axios.CanceledError()); return; }
      const onAbort = () => { clearTimeout(timer); reject(new axios.CanceledError()); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    }),
    private readonly circuitBreaker = new SourceCircuitBreaker(),
  ) {}

  private isRetryableStatus(status: number): boolean {
    return status === 429 || status === 408 || (status >= 500 && status <= 599);
  }

  private getRetryAfterMs(value: unknown): number | undefined {
    if (value === undefined || value === null) return undefined;

    const raw = String(value).trim();
    if (!raw) return undefined;

    if (/^\d+(?:\.\d+)?$/.test(raw)) return Math.min(Number(raw) * 1000, MAX_RETRY_AFTER_MS);
    const date = Date.parse(raw);
    return Number.isFinite(date) ? Math.min(Math.max(0, date - Date.now()), MAX_RETRY_AFTER_MS) : undefined;
  }

  async fetch(options: FetchOptions): Promise<RawResponseSnapshot> {
    if (options.signal?.aborted) throw new axios.CanceledError();
    const source = this.getSourceKey(options.url);
    this.circuitBreaker.beforeRequest(source);

    try {
      const snapshot = await this.fetchWithRetries(options);
      if (this.isRetryableStatus(snapshot.statusCode)) this.circuitBreaker.recordFailure(source);
      else this.circuitBreaker.recordSuccess(source);
      return snapshot;
    } catch (error) {
      if (axios.isCancel(error) || options.signal?.aborted) this.circuitBreaker.abandonProbe(source);
      else this.circuitBreaker.recordFailure(source);
      throw error;
    }
  }

  private getSourceKey(url: string): string {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return url.trim().toLowerCase();
    }
  }

  private async fetchWithRetries(options: FetchOptions): Promise<RawResponseSnapshot> {
    const startedAt = Date.now();
    const config: AxiosRequestConfig = {
      method: options.method ?? 'GET',
      url: options.url,
      headers: options.headers,
      timeout: options.timeoutMs ?? 15_000,
      signal: options.signal,
      maxContentLength: 10 * 1024 * 1024,
      maxBodyLength: 1024 * 1024,
      validateStatus: () => true,
    };

    let response: AxiosResponse | undefined;

    const maxAttempts = config.method === 'POST' ? 1 : MAX_ATTEMPTS;
    const configuredBackoff = options.retryAfterMs;
    const baseBackoff = configuredBackoff !== undefined && Number.isFinite(configuredBackoff) && configuredBackoff >= 0
      ? configuredBackoff : BASE_BACKOFF_MS;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (options.signal?.aborted) throw new axios.CanceledError();
      try {
        response = await this.request(config);
      } catch (error) {
        if (axios.isCancel(error) || options.signal?.aborted || maxAttempts === 1) throw error;
        if (attempt === maxAttempts) throw new FetchRetryError(`Network request failed after ${attempt} attempts`, { cause: error });
        await this.delay(Math.min(baseBackoff * (2 ** (attempt - 1)), MAX_BACKOFF_MS), options.signal);
        continue;
      }

      if (!this.isRetryableStatus(response.status) || attempt === maxAttempts) {
        break;
      }

      const retryHeader = Object.entries(response.headers ?? {}).find(([key]) => key.toLowerCase() === 'retry-after')?.[1];
      const retryAfter = this.getRetryAfterMs(retryHeader);
      const backoff = Math.min(baseBackoff * (2 ** (attempt - 1)), MAX_BACKOFF_MS);
      await this.delay(retryAfter ?? backoff, options.signal);
    }

    if (!response) {
      throw new Error(`Fetch failed for ${options.url}: no response received`);
    }

    if (maxAttempts > 1 && this.isRetryableStatus(response.status)) {
      throw new HttpStatusRetryError(response.status);
    }

    const elapsed = Date.now() - startedAt;
    const headers = Object.fromEntries(
      Object.entries(response.headers ?? {}).map(([key, value]) => [key, String(value)]),
    );

    return {
      url: (response.request as { res?: { responseUrl?: string } } | undefined)?.res?.responseUrl
        ?? response.config.url
        ?? options.url,
      method: config.method?.toUpperCase() ?? 'GET',
      statusCode: response.status,
      responseTimeMs: elapsed,
      timestamp: new Date().toISOString(),
      headers,
      rawHtml: typeof response.data === 'string' ? response.data : undefined,
      rawJson: typeof response.data === 'object' ? JSON.stringify(response.data) : undefined,
    };
  }

  async fetchConditional(options: FetchOptions): Promise<ConditionalFetchResult> {
    const headers = { ...options.headers };
    if (options.etag) headers['If-None-Match'] = options.etag;
    if (options.lastModified) headers['If-Modified-Since'] = options.lastModified;

    const snapshot = await this.fetch({ ...options, headers });
    return { snapshot, notModified: snapshot.statusCode === 304 };
  }
}
