import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { Navbar } from "@/components/Navbar";

function renderNavbar() {
  return render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>,
  );
}

describe("Navbar", () => {
  it("keeps Transparency standalone and removes it from the desktop Project menu", () => {
    renderNavbar();

    const transparencyLinks = screen.getAllByRole("link", { name: "Transparency" });
    expect(transparencyLinks).toHaveLength(1);
    transparencyLinks.forEach((link) => {
      expect(link).toHaveAttribute("href", "/transparency");
    });

    const projectMenu = screen.getByText("Project", { selector: "summary" }).closest("details");
    expect(projectMenu).not.toBeNull();

    const projectLinks = within(projectMenu as HTMLElement).getAllByRole("link");
    expect(projectLinks.map((link) => link.textContent)).toEqual([
      "About",
      "Roadmap",
      "Governance",
      "Impact",
      "Docs",
    ]);
    expect(within(projectMenu as HTMLElement).queryByRole("link", { name: "Transparency" })).not.toBeInTheDocument();
  });

  it("keeps Transparency standalone and removes it from the mobile Project section", () => {
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("link", { name: "Transparency" })).toHaveAttribute(
      "href",
      "/transparency",
    );
    const projectHeading = within(dialog).getByText("Project", { selector: "div" });
    const projectSection = projectHeading.parentElement;
    expect(projectSection).not.toBeNull();

    const projectLinks = within(projectSection as HTMLElement).getAllByRole("link");
    expect(projectLinks.map((link) => link.textContent)).toEqual([
      "About",
      "Roadmap",
      "Governance",
      "Impact",
      "Docs",
    ]);
    expect(within(projectSection as HTMLElement).queryByRole("link", { name: "Transparency" })).not.toBeInTheDocument();
  });
});
