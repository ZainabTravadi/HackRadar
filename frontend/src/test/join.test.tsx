import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Join from "@/pages/Join";

function renderJoin() {
  return render(
    <MemoryRouter>
      <Join />
    </MemoryRouter>,
  );
}

describe("Join page", () => {
  test("explains that contributors do not need to submit an application", () => {
    renderJoin();

    expect(screen.getByText(/No application or registration is required/i)).toBeInTheDocument();
    expect(screen.getByText(/You do not need to submit an application/i)).toBeInTheDocument();
  });

  test("links directly to GitHub issues, repository, and contribution guidelines", () => {
    renderJoin();

    expect(screen.getByRole("link", { name: /Browse open issues/i })).toHaveAttribute(
      "href",
      "https://github.com/ZainabTravadi/HackRadar/issues",
    );

    expect(screen.getByRole("link", { name: /Read contributing guidelines/i })).toHaveAttribute(
      "href",
      "https://github.com/ZainabTravadi/HackRadar/blob/main/CONTRIBUTING.md",
    );

    expect(screen.getByRole("link", { name: /Visit repository/i })).toHaveAttribute(
      "href",
      "https://github.com/ZainabTravadi/HackRadar",
    );
  });

  test("shows all four contribution areas", () => {
    renderJoin();

    expect(screen.getByText("Crawler & Data")).toBeInTheDocument();
    expect(screen.getByText("Frontend & UX")).toBeInTheDocument();
    expect(screen.getByText("Documentation & Community")).toBeInTheDocument();
    expect(screen.getByText("Testing & Reliability")).toBeInTheDocument();
  });

  test("explains the GitHub-first contribution workflow", () => {
    renderJoin();

    expect(screen.getByText("1. Find an issue")).toBeInTheDocument();
    expect(screen.getByText("2. Request assignment")).toBeInTheDocument();
    expect(screen.getByText(/comment \/assign/i)).toBeInTheDocument();
    expect(screen.getByText("3. Follow the guidelines")).toBeInTheDocument();
    expect(screen.getByText("4. Open a pull request")).toBeInTheDocument();
  });

  test("does not render the retired application form", () => {
    renderJoin();

    expect(screen.queryByLabelText(/Email/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit|Start my application/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Application progress/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
