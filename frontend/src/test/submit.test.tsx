import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Submit from "@/pages/Submit";

describe("hackathon suggestion page", () => {
  it("clearly explains that suggestions are not stored and links to the project", () => {
    render(<MemoryRouter><Submit /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: /submit a hackathon/i })).toBeInTheDocument();
    expect(screen.getByText(/does not currently store hackathon suggestions/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open the hackradar repository/i })).toHaveAttribute("href", "https://github.com/ZainabTravadi/HackRadar");
    expect(screen.getByRole("link", { name: /how listings are collected/i })).toHaveAttribute("href", "/transparency");
  });
});
