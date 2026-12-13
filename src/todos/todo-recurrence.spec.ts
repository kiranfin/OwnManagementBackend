import { RecurrenceType } from "@prisma/client";
import { nextOccurrenceDates, RepeatingTodo } from "./todo-recurrence";

const BERLIN = "Europe/Berlin";
const base: RepeatingTodo = {
  endAt: null,
  recurrenceAnchorDay: null,
  recurrenceInterval: null,
  recurrenceType: RecurrenceType.WEEKLY,
  recurrenceUntil: null,
  recurrenceWeekdays: [],
  reminderAt: null,
  startAt: new Date("2026-12-14T09:00:00Z")
};

describe("nextOccurrenceDates", () => {
  it("moves a weekly todo by seven days", () => {
    const next = nextOccurrenceDates(base, new Date("2026-12-14T10:00:00Z"), BERLIN);

    expect(next?.startAt).toEqual(new Date("2026-12-21T09:00:00Z"));
  });

  it("skips occurrences that are already in the past", () => {
    const next = nextOccurrenceDates(base, new Date("2027-01-05T10:00:00Z"), BERLIN);

    expect(next?.startAt).toEqual(new Date("2027-01-11T09:00:00Z"));
  });

  it("keeps the distance of end and reminder to the start", () => {
    const todo = { ...base, endAt: new Date("2026-12-14T10:30:00Z"), reminderAt: new Date("2026-12-14T08:45:00Z") };
    const next = nextOccurrenceDates(todo, new Date("2026-12-14T10:00:00Z"), BERLIN);

    expect(next?.endAt).toEqual(new Date("2026-12-21T10:30:00Z"));
    expect(next?.reminderAt).toEqual(new Date("2026-12-21T08:45:00Z"));
  });

  it("returns the 31st again after a short month", () => {
    const todo = { ...base, recurrenceAnchorDay: 31, recurrenceType: RecurrenceType.MONTHLY, startAt: new Date("2027-02-28T09:00:00Z") };

    expect(nextOccurrenceDates(todo, new Date("2027-02-28T10:00:00Z"), BERLIN)?.startAt).toEqual(new Date("2027-03-31T08:00:00Z"));
  });

  it("ends the series when the next date is after the until date", () => {
    const todo = { ...base, recurrenceUntil: new Date("2026-12-20T00:00:00Z") };

    expect(nextOccurrenceDates(todo, new Date("2026-12-14T10:00:00Z"), BERLIN)).toBeNull();
  });

  it("keeps the last date that is exactly the until date", () => {
    const todo = { ...base, recurrenceUntil: new Date("2026-12-21T09:00:00Z") };

    expect(nextOccurrenceDates(todo, new Date("2026-12-14T10:00:00Z"), BERLIN)?.startAt).toEqual(new Date("2026-12-21T09:00:00Z"));
  });
});
