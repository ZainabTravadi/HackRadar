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
}

export interface ConditionalFetchResult {
  snapshot: RawResponseSnapshot;
  notModified: boolean;
}

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 5000;
const MAX_RETRY_AFTER_MS = 30_000;

export class HttpStatusRetryError extends Error {
  constructor(status: number, url: string) {
    super(`HTTP ${status} after ${MAX_ATTEMPTS} attempts fetching ${url}`);
    this.name = 'HttpStatusRetryError';
  }
}

type AxiosRequest = (config: AxiosRequestConfig) => Promise<AxiosResponse>;
type Delay = (ms: number) => Promise<void>;

export class Fetcher {
  constructor(
    private readonly request: AxiosRequest = (config) => axios.request(config),
    private readonly delay: Delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  private isRetryableStatus(status: number): boolean {
    return status === 429 || status === 408 || (status >= 500 && status <= 599);
  }

  private getRetryAfterMs(value: unknown): number | undefined {
    if (value === undefined || value === null) return undefined;

    const raw = String(value).trim();
    if (!raw) return undefined;

    const seconds = Number(raw);
    const milliseconds = Number.isFinite(seconds) && seconds >= 0
      ? seconds * 1000
      : Date.parse(raw) - Date.now();

    if (!Number.isFinite(milliseconds) || milliseconds < 0) return undefined;

    return Math.min(milliseconds, MAX_RETRY_AFTER_MS);
  }

  async fetch(options: FetchOptions): Promise<RawResponseSnapshot> {
    const startedAt = Date.now();
    const config: AxiosRequestConfig = {
      method: options.method ?? 'GET',
      url: options.url,
      headers: options.headers,
      timeout: options.timeoutMs ?? 15_000,
      maxContentLength: 10 * 1024 * 1024,
      maxBodyLength: 1024 * 1024,
      validateStatus: () => true,
    };

    let response: AxiosResponse | undefined;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      response = await this.request(config);

      if (!this.isRetryableStatus(response.status) || attempt === MAX_ATTEMPTS) {
        break;
      }

      const retryAfter = this.getRetryAfterMs(response.headers?.['retry-after']);
      const baseBackoff = options.retryAfterMs ?? BASE_BACKOFF_MS;
      const backoff = Math.min(baseBackoff * (2 ** (attempt - 1)), MAX_BACKOFF_MS);
      await this.delay(retryAfter ?? backoff);
    }

    if (!response) {
      throw new Error(`Fetch failed for ${options.url}: no response received`);
    }

    if (this.isRetryableStatus(response.status)) {
      throw new HttpStatusRetryError(response.status, options.url);
    }

    const elapsed = Date.now() - startedAt;
    const headers = Object.fromEntries(
      Object.entries(response.headers ?? {}).map(([key, value]) => [key, String(value)]),
    );

    return {
      url: response.config.url ?? options.url,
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


