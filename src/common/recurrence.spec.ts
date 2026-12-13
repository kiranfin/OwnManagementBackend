import { BadRequestException } from "@nestjs/common";
import { RecurrenceType } from "@prisma/client";
import { nextOccurrenceAfter, normalizeWeekdays, RecurrenceRule, validateInterval } from "./recurrence";

const BERLIN = "Europe/Berlin";
/** The last Sunday of a month at 01:00 UTC, when the EU changes the clock. */
const lastSundayUtc = (year: number, month: number) => {
  const last = new Date(Date.UTC(year, month, 0, 1));
  return new Date(last.getTime() - last.getUTCDay() * 86_400_000);
};
/** Wall clock in Berlin as an instant: winter is UTC+1, summer (last Sunday of March to last Sunday of October) UTC+2. */
const berlin = (value: string) => {
  const [date, time = "10:00"] = value.split(" ");
  const year = Number(date.slice(0, 4));
  const asWinter = new Date(`${date}T${time}:00+01:00`);
  const summer = asWinter >= lastSundayUtc(year, 3) && asWinter < lastSundayUtc(year, 10);
  return summer ? new Date(`${date}T${time}:00+02:00`) : asWinter;
};
const next = (scheduled: string | null, rule: RecurrenceRule, after: string) =>
  nextOccurrenceAfter(scheduled ? berlin(scheduled) : null, rule, berlin(after), BERLIN);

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

describe("normalizeWeekdays", () => {
  it("sorts and de-duplicates weekdays of a weekly rule", () => {
    expect(normalizeWeekdays(RecurrenceType.WEEKLY, [4, 1, 4])).toEqual([1, 4]);
  });

  it("rejects weekdays on other rules and values outside 1 to 7", () => {
    expect(() => normalizeWeekdays(RecurrenceType.DAILY, [1])).toThrow(BadRequestException);
    expect(() => normalizeWeekdays(RecurrenceType.WEEKLY, [0])).toThrow(BadRequestException);
    expect(() => normalizeWeekdays(RecurrenceType.WEEKLY, [8])).toThrow(BadRequestException);
  });

  it("returns an empty set when none is given", () => {
    expect(normalizeWeekdays(RecurrenceType.MONTHLY)).toEqual([]);
  });
});

describe("nextOccurrenceAfter", () => {
  it("moves a daily rule one day past its scheduled date", () => {
    expect(next("2026-12-09", { type: RecurrenceType.DAILY }, "2026-12-08")).toEqual(berlin("2026-12-10"));
  });

  it("skips every date that already passed", () => {
    expect(next("2026-12-01", { type: RecurrenceType.WEEKLY }, "2026-12-16")).toEqual(berlin("2026-12-22"));
  });

  it("counts from the completion when there is no scheduled date", () => {
    expect(next(null, { interval: 3, type: RecurrenceType.CUSTOM_INTERVAL }, "2026-12-09")).toEqual(berlin("2026-12-12"));
  });

  it("rejects a custom rule without interval", () => {
    expect(() => next(null, { type: RecurrenceType.CUSTOM_INTERVAL }, "2026-12-09")).toThrow(BadRequestException);
  });

  it("keeps 10:00 on the wall clock across the spring daylight saving change", () => {
    const result = next("2027-03-27", { type: RecurrenceType.DAILY }, "2027-03-27 09:00");

    expect(result).toEqual(new Date("2027-03-28T08:00:00Z"));
  });

  it("keeps 10:00 on the wall clock across the autumn daylight saving change", () => {
    const result = next("2026-10-24", { type: RecurrenceType.DAILY }, "2026-10-24 09:00");

    expect(result.toISOString()).toBe("2026-10-25T09:00:00.000Z");
    expect(nextOccurrenceAfter(result, { type: RecurrenceType.DAILY }, result, BERLIN).toISOString()).toBe("2026-10-26T09:00:00.000Z");
  });

  describe("monthly", () => {
    const monthly = { type: RecurrenceType.MONTHLY };

    it("clamps the 31st to the end of shorter months and returns to it", () => {
      const february = next("2027-01-31", monthly, "2027-01-31");
      expect(february).toEqual(berlin("2027-02-28"));

      const march = nextOccurrenceAfter(february, { ...monthly, anchorDay: 31 }, february, BERLIN);
      expect(march).toEqual(berlin("2027-03-31"));
    });

    it("knows the leap day", () => {
      expect(next("2028-01-31", monthly, "2028-01-31")).toEqual(berlin("2028-02-29"));
    });

    it("rolls over the year", () => {
      expect(next("2026-12-15", monthly, "2026-12-15")).toEqual(berlin("2027-01-15"));
    });
  });

  describe("yearly", () => {
    it("adds one year", () => {
      expect(next("2026-05-04", { type: RecurrenceType.YEARLY }, "2026-05-04")).toEqual(berlin("2027-05-04"));
    });

    it("moves 29 February to 28 February in a common year", () => {
      expect(next("2028-02-29", { type: RecurrenceType.YEARLY }, "2028-02-29")).toEqual(berlin("2029-02-28"));
    });
  });

  describe("weekly with weekdays", () => {
    const monThu = { type: RecurrenceType.WEEKLY, weekdays: [1, 4] };

    it("goes from Monday to Thursday and from Thursday to the next Monday", () => {
      expect(next("2026-12-14", monThu, "2026-12-14")).toEqual(berlin("2026-12-17"));
      expect(next("2026-12-17", monThu, "2026-12-17")).toEqual(berlin("2026-12-21"));
    });

    it("finds the next listed day from a start on another weekday", () => {
      expect(next("2026-12-16", monThu, "2026-12-16")).toEqual(berlin("2026-12-17"));
    });

    it("skips missed weekdays after a late completion", () => {
      expect(next("2026-12-14", monThu, "2026-12-23")).toEqual(berlin("2026-12-24"));
    });
  });
});
