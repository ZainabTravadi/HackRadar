import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetchJson } from "../lib/api";

describe("apiFetchJson", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("preserves the status and message from server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Service unavailable" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    await expect(apiFetchJson("/api/hackathons/ai-builders")).rejects.toMatchObject({
      name: "ApiError",
      message: "Service unavailable",
      status: 503,
    } satisfies Partial<ApiError>);
  });
});
