import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetchJson } from "../lib/api";

const TIMEOUT_MESSAGE = "The request timed out. Please try again.";
const TIMEOUT_MS = 15_000;

function createResponse(
  signal: AbortSignal | undefined,
  options: { ok?: boolean; status?: number } = {},
): Response {
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    headers: new Headers({ "content-type": "application/json" }),
    json: vi.fn(() => new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }

      signal?.addEventListener(
        "abort",
        () => reject(new DOMException("Aborted", "AbortError")),
        { once: true },
      );
    })),
  } as unknown as Response;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("apiFetchJson request lifecycle", () => {
  it("times out while reading a successful JSON body", async () => {
    vi.useFakeTimers();

    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal);
    }));

    const request = apiFetchJson("/api/test");
    const rejection = expect(request).rejects.toThrow(TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

    await rejection;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("times out while reading an error response body", async () => {
    vi.useFakeTimers();

    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal, { ok: false, status: 500 });
    }));

    const request = apiFetchJson("/api/test");
    const rejection = expect(request).rejects.toThrow(TIMEOUT_MESSAGE);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

    await rejection;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("supports caller cancellation while reading a successful body", async () => {
    const caller = new AbortController();
    const removeAbortListener = vi.spyOn(caller.signal, "removeEventListener");
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal);
    }));

    const request = apiFetchJson("/api/test", { signal: caller.signal });
    await Promise.resolve();
    caller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(signal?.aborted).toBe(true);
    expect(removeAbortListener).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("supports caller cancellation while reading an error body", async () => {
    const caller = new AbortController();
    const removeAbortListener = vi.spyOn(caller.signal, "removeEventListener");
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal, { ok: false, status: 503 });
    }));

    const request = apiFetchJson("/api/test", { signal: caller.signal });
    await Promise.resolve();
    caller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(signal?.aborted).toBe(true);
    expect(removeAbortListener).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("preserves API error status and cleans up after an error response", async () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const removeAbortListener = vi.spyOn(caller.signal, "removeEventListener");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Service unavailable" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }),
    ));

    await expect(apiFetchJson("/api/test", { signal: caller.signal })).rejects.toMatchObject({
      name: "ApiError",
      message: "Service unavailable",
      status: 503,
    } satisfies Partial<ApiError>);
    expect(vi.getTimerCount()).toBe(0);
    expect(removeAbortListener).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("returns normally when JSON body consumption completes and cleans up", async () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const removeAbortListener = vi.spyOn(caller.signal, "removeEventListener");
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: vi.fn().mockResolvedValue({ success: true }),
    } as unknown as Response)));

    await expect(apiFetchJson("/api/test", { signal: caller.signal })).resolves.toEqual({
      success: true,
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(removeAbortListener).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("preserves HTTP 204 behavior without reading a body", async () => {
    vi.useFakeTimers();
    const json = vi.fn();
    const caller = new AbortController();
    const removeAbortListener = vi.spyOn(caller.signal, "removeEventListener");
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 204,
      headers: new Headers(),
      json,
    } as unknown as Response)));

    await expect(apiFetchJson("/api/test", { signal: caller.signal })).resolves.toBeUndefined();
    expect(json).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(removeAbortListener).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});
