import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetchJson } from "../lib/api";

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

      // Deliberately remain pending until the request signal aborts.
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

    vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal);
    }));

    const request = apiFetchJson("/api/test");
    const rejection = expect(request).rejects.toThrow(TIMEOUT_MESSAGE);

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

    await rejection;
    expect(signal?.aborted).toBe(true);
  });

  it("times out while reading an error response body", async () => {
    vi.useFakeTimers();

    let signal: AbortSignal | undefined;

    vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal, { ok: false, status: 500 });
    }));

    const request = apiFetchJson("/api/test");
    const rejection = expect(request).rejects.toThrow(TIMEOUT_MESSAGE);

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

    await rejection;
    expect(signal?.aborted).toBe(true);
  });

  it("supports caller cancellation while reading the response body", async () => {
    const caller = new AbortController();
    let signal: AbortSignal | undefined;

    vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
      signal = init?.signal as AbortSignal;
      return createResponse(signal);
    }));

    const request = apiFetchJson("/api/test", { signal: caller.signal });

    await Promise.resolve();
    caller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(signal?.aborted).toBe(true);
  });

  it("returns normally when JSON body consumption completes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: vi.fn().mockResolvedValue({ success: true }),
    } as unknown as Response)));

    await expect(apiFetchJson("/api/test")).resolves.toEqual({
      success: true,
    });
  });

  it("preserves HTTP 204 behavior without reading a body", async () => {
    const json = vi.fn();

    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 204,
      headers: new Headers(),
      json,
    } as unknown as Response)));

    await expect(apiFetchJson("/api/test")).resolves.toBeUndefined();
    expect(json).not.toHaveBeenCalled();
  });
});
