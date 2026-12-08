import { BadRequestException } from "@nestjs/common";
import { RecurrenceType } from "@prisma/client";
import { nextDueAfterCompletion, validateInterval } from "./recurrence";

describe("validateInterval", () => {
  it("requires a positive interval for custom recurrence", () => {
    expect(() => validateInterval(RecurrenceType.CUSTOM_INTERVAL)).toThrow(BadRequestException);
    expect(() => validateInterval(RecurrenceType.CUSTOM_INTERVAL, 0)).toThrow(BadRequestException);
    expect(() => validateInterval(RecurrenceType.CUSTOM_INTERVAL, 3)).not.toThrow();
  });

  it("ignores the interval for fixed recurrences", () => {
    expect(() => validateInterval(RecurrenceType.WEEKLY, null)).not.toThrow();
  });
});

describe("nextDueAfterCompletion", () => {
  const day = (value: string) => new Date(`${value}T08:00:00`);

  it("moves a daily routine one day past its due date", () => {
    const task = { interval: null, nextDueAt: day("2026-12-09"), recurrenceType: RecurrenceType.DAILY };

    expect(nextDueAfterCompletion(task, day("2026-12-08"))).toEqual(day("2026-12-10"));
  });

  it("skips every date that already passed", () => {
    const task = { interval: null, nextDueAt: day("2026-12-01"), recurrenceType: RecurrenceType.WEEKLY };

    expect(nextDueAfterCompletion(task, day("2026-12-16"))).toEqual(day("2026-12-22"));
  });

  it("counts from the completion when the routine had no due date", () => {
    const task = { interval: 3, nextDueAt: null, recurrenceType: RecurrenceType.CUSTOM_INTERVAL };

    expect(nextDueAfterCompletion(task, day("2026-12-09"))).toEqual(day("2026-12-12"));
  });

  it("adds a calendar month for monthly routines", () => {
    const task = { interval: null, nextDueAt: day("2026-11-15"), recurrenceType: RecurrenceType.MONTHLY };

    expect(nextDueAfterCompletion(task, day("2026-11-15"))).toEqual(day("2026-12-15"));
  });

  it("rejects a custom routine without interval", () => {
    const task = { interval: null, nextDueAt: null, recurrenceType: RecurrenceType.CUSTOM_INTERVAL };

    expect(() => nextDueAfterCompletion(task, day("2026-12-09"))).toThrow(BadRequestException);
  });
});
