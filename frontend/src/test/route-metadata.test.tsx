import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import RouteMetadata from "../components/RouteMetadata";

afterEach(() => {
  cleanup();
  document.head.querySelectorAll('meta[name="robots"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"]').forEach((node) => node.remove());
});

describe("route metadata", () => {
  it("sets a route-specific title, description, and canonical URL", async () => {
    render(
      <MemoryRouter initialEntries={["/hackathons/ai"]}>
        <RouteMetadata />
      </MemoryRouter>,
    );

    await waitFor(() => expect(document.title).toBe("AI Hackathons | HackRadar"));
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute("content")).toContain("AI hackathons");
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://hackradar-nine.vercel.app/hackathons/ai");
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("index,follow");
  });

  it("keeps unknown routes out of search results", async () => {
    render(
      <MemoryRouter initialEntries={["/internal-preview"]}>
        <RouteMetadata />
      </MemoryRouter>,
    );

    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,follow"));
  });

  it.each(["/roadmap", "/governance", "/impact"])(
    "keeps removed route %s out of search results",
    async (route) => {
      render(
        <MemoryRouter initialEntries={[route]}>
          <RouteMetadata />
        </MemoryRouter>,
      );

      await waitFor(() =>
        expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,follow"),
      );
    },
  );
});
