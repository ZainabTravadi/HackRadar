import { describe, expect, it } from "vitest";
import { getDeadlineInfo, getStatus, type Hackathon } from "../data/hackathons";
import {
  CLOSING_SOON_WINDOW_MS,
  computeHackathonStatus,
  hasEventEnded,
} from "../lib/hackathonStatus";

const now = new Date("2030-06-15T12:00:00.000Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
const realDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

describe("event lifecycle status", () => {
  it("does not end an event when registration has closed but the event continues", () => {
    expect(computeHackathonStatus({ registrationDeadline: days(-5), eventEndDate: days(10) }, now)).toBe("open");
  });

  it("does not end an event when submission has closed but the event continues", () => {
    expect(computeHackathonStatus(
      { registrationDeadline: days(-10), submissionDeadline: days(-2), eventEndDate: days(7) },
      now,
    )).toBe("open");
  });

  it("ends an event only after its own end date", () => {
    expect(computeHackathonStatus({ eventEndDate: days(-1) }, now)).toBe("ended");
    expect(computeHackathonStatus({ endDate: days(-1) }, now)).toBe("ended");
    expect(hasEventEnded({ startDate: days(-30) }, now)).toBe(false);
  });

  it("does not end an event with missing dates", () => {
    expect(computeHackathonStatus({}, now)).toBe("upcoming");
    expect(computeHackathonStatus({ registrationDeadline: days(-2) }, now)).not.toBe("ended");
    expect(computeHackathonStatus({ submissionDeadline: days(-2) }, now)).not.toBe("ended");
  });

  it("does not end an event with invalid dates", () => {
    for (const invalid of ["", "   ", "not-a-date", "2026-02-30", "2026-13-01"]) {
      expect(computeHackathonStatus({ eventEndDate: invalid }, now)).not.toBe("ended");
    }
  });

  it("rejects offsetless ISO-like date-times", () => {
    expect(computeHackathonStatus({ eventEndDate: "2030-06-15T12:00:00" }, now)).not.toBe("ended");
    expect(computeHackathonStatus({ eventEndDate: "2030-06-15 12:00:00" }, now)).not.toBe("ended");
  });

  it("treats equivalent timezone instants the same", () => {
    expect(computeHackathonStatus({ eventEndDate: "2030-06-14T00:00:00Z" }, now)).toBe("ended");
    expect(computeHackathonStatus({ eventEndDate: "2030-06-14T05:30:00+05:30" }, now)).toBe("ended");
    expect(computeHackathonStatus({ eventEndDate: "2030-06-15T23:59:59+00:00" }, now)).toBe("closing_soon");
    expect(computeHackathonStatus({ eventEndDate: "2030-06-20T04:00:00+05:30" }, now)).toBe("open");
    expect(computeHackathonStatus({ eventEndDate: "2030-06-19T22:30:00Z" }, now)).toBe("open");
    // Date-only values are UTC midnight, so every host agrees.
    expect(computeHackathonStatus({ eventEndDate: "2030-06-15" }, now)).toBe("ended");
    expect(computeHackathonStatus({ eventEndDate: "2030-06-20" }, now)).toBe("open");
  });

  it("flags an event ending inside the closing window", () => {
    const boundary = new Date(now.getTime() + CLOSING_SOON_WINDOW_MS);
    expect(computeHackathonStatus({ endDate: boundary }, now)).toBe("closing_soon");
    expect(computeHackathonStatus({ endDate: new Date(boundary.getTime() + 1) }, now)).toBe("open");
  });

  it("shows the same lifecycle status on list filtering and detail views", () => {
    const event: Hackathon = {
      slug: "ongoing-event",
      title: "Ongoing Event",
      platform: "Devpost",
      description: "",
      registrationDeadline: realDays(-2),
      submissionDeadline: null,
      eventEndDate: realDays(10),
      mode: "Online",
      status: "Open",
      location: null,
      tags: [],
      organizer: "Devpost",
      url: "https://example.com/ongoing-event",
      updatedHoursAgo: 1,
    };

    const listStatus = getStatus(event);
    const detailStatus = getDeadlineInfo(event).status;
    expect(listStatus).not.toBe("Ended");
    expect(detailStatus).toBe(listStatus);
  });

  it("shows the next future milestone instead of a past registration deadline", () => {
    const event: Pick<Hackathon, "registrationDeadline" | "submissionDeadline" | "startDate" | "eventEndDate"> = {
      registrationDeadline: realDays(-5),
      submissionDeadline: realDays(9),
      startDate: realDays(1),
      eventEndDate: realDays(10),
    };

    const deadline = getDeadlineInfo(event);
    expect(deadline.deadline?.toISOString()).toBe(new Date(event.submissionDeadline!).toISOString());
  });
});
