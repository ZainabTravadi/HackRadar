import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeadlineAlertsForm } from "../components/DeadlineAlertsForm";

const api = vi.hoisted(() => vi.fn());
vi.mock("../lib/api", () => ({ apiFetchJson: api }));

describe("deadline alert subscription form", () => {
  afterEach(() => api.mockReset());

  it("submits the selected alert window and current search filters", async () => {
    api.mockResolvedValue({ message: "If confirmation is needed, check your inbox for instructions." });
    const filters = {
      query: "AI safety",
      mode: "Hybrid",
      theme: "AI",
      country: "Canada",
      status: "Closing Soon",
      platform: "Devpost",
    };
    render(<DeadlineAlertsForm filters={filters} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Email address for deadline alerts" }), {
      target: { value: "person@example.com" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Deadline alert window" }), {
      target: { value: "7" },
    });
    const form = screen.getByRole("button", { name: "Enable alerts" }).closest("form");
    if (!form) throw new Error("Expected the subscription button to belong to a form.");
    fireEvent.submit(form);

    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(api).toHaveBeenCalledWith("/api/notifications/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "person@example.com", daysBefore: 7, filters }),
    });
    expect(await screen.findByRole("status")).toHaveTextContent("If confirmation is needed");
  });

  it("forwards Upcoming status filter unchanged when subscribing", async () => {
    api.mockResolvedValue({ message: "If confirmation is needed, check your inbox for instructions." });
    const filters = {
      query: "",
      mode: "all",
      theme: "all",
      country: "all",
      status: "Upcoming",
      platform: "all",
    };
    render(<DeadlineAlertsForm filters={filters} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Email address for deadline alerts" }), {
      target: { value: "upcoming@example.com" },
    });
    const form = screen.getByRole("button", { name: "Enable alerts" }).closest("form");
    if (!form) throw new Error("Expected the subscription button to belong to a form.");
    fireEvent.submit(form);

    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(api).toHaveBeenCalledWith("/api/notifications/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "upcoming@example.com", daysBefore: 3, filters }),
    });
  });
});
