import { describe, expect, it } from "vitest";
import { formatEligibility } from "@/data/hackathons";

describe("eligibility display", () => {
  it.each([
    ["open", "Open to everyone"],
    ["student_only", "Students only"],
    ["invite_only", "Invitation only"],
    ["regional", "Regional restrictions"],
    ["unknown", "Eligibility not specified"],
    [undefined, "Eligibility not specified"],
    ["invalid", "Eligibility not specified"],
  ])("formats %s", (value, label) => {
    expect(formatEligibility(value)).toBe(label);
  });
});
