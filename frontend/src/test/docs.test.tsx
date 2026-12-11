import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import Docs from "@/pages/Docs";

describe("Docs page", () => {
  it("keeps every resource card equal-height and preserves its destination", () => {
    render(
      <MemoryRouter>
        <Docs />
      </MemoryRouter>,
    );

    const grid = screen.getByRole("heading", { name: "API" }).closest("a")?.parentElement;
    expect(grid).not.toBeNull();
    expect(grid).toHaveClass("grid", "md:grid-cols-2", "xl:grid-cols-3");

    const links = within(grid as HTMLElement).getAllByRole("link");
    expect(links).toHaveLength(6);
    links.forEach((link) => {
      expect(link).toHaveClass("h-full");
      expect(within(link).getByRole("heading")).toBeInTheDocument();
      expect(within(link).getByText(/.+/, { selector: "p" })).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: /API Public endpoints/i })).toHaveAttribute("href", "/api");
    expect(screen.getByRole("link", { name: /Contributing How to contribute/i })).toHaveAttribute(
      "href",
      "https://github.com/ZainabTravadi/HackRadar/blob/main/CONTRIBUTING.md",
    );
    expect(screen.getByRole("link", { name: /Transparency Transparency reports/i })).toHaveAttribute(
      "href",
      "/transparency",
    );
  });
});
