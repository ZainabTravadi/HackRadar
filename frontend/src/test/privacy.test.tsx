import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Privacy from "@/pages/Privacy";

describe("Privacy Policy draft", () => {
  it("publishes the authorized privacy contact and describes key data handling limits", () => {
    render(
      <MemoryRouter>
        <Privacy />
      </MemoryRouter>,
    );

    expect(screen.getAllByRole("link", { name: "zainabtravadi421@gmail.com" })[0]).toHaveAttribute(
      "href",
      "mailto:zainabtravadi421@gmail.com",
    );
    expect(screen.getByText(/migrations have not been applied, no scheduler is configured, and cleanup remains dry-run/i)).toBeInTheDocument();
    expect(screen.getByText(/HackRadar is available to people under 18 and does not impose an age gate/i)).toBeInTheDocument();
  });
});
