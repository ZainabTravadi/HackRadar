import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchJson } from './api';

describe('apiFetchJson', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('rejects immediately without calling fetch when signal is pre-aborted', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const controller = new AbortController();
    const addListenerSpy = vi.spyOn(controller.signal, 'addEventListener');
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout');
    const reason = new DOMException('Already aborted', 'AbortError');
    controller.abort(reason);

    await expect(apiFetchJson('/api/hackathons', { signal: controller.signal })).rejects.toBe(reason);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(addListenerSpy).not.toHaveBeenCalled();
    expect(setTimeoutSpy).not.toHaveBeenCalled();
  });

  it('aborts an in-flight request when caller signal aborts later and cleans up', async () => {
    const controller = new AbortController();
    const removeListenerSpy = vi.spyOn(controller.signal, 'removeEventListener');
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = apiFetchJson('/api/hackathons', { signal: controller.signal });
    const reason = new DOMException('Cancelled mid-flight', 'AbortError');
    controller.abort(reason);

    await expect(promise).rejects.toBe(reason);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(removeListenerSpy).toHaveBeenCalledTimes(1);
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects with timeout message when request exceeds timeout', async () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Timed out', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = apiFetchJson('/api/hackathons');
    const assertion = expect(promise).rejects.toThrow('The request timed out. Please try again.');
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
  });

  it('returns parsed JSON and cleans up timers and listeners on success', async () => {
    const controller = new AbortController();
    const removeListenerSpy = vi.spyOn(controller.signal, 'removeEventListener');
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await apiFetchJson<{ ok: boolean }>('/api/hackathons', { signal: controller.signal });
    expect(result).toEqual({ ok: true });
    expect(removeListenerSpy).toHaveBeenCalledTimes(1);
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
  });
});
