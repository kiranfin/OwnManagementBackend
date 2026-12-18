import { hourlyMax } from "./players-history";

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const HOUR = 60 * 60 * 1000;
const row = (hoursAgo: number, online: number | null) => ({
  checkedAt: new Date(NOW - hoursAgo * HOUR - 5 * 60_000),
  details: online === null ? null : { players: { max: 20, online, sample: [] } }
});

describe("hourlyMax", () => {
  it("gives 24 values, oldest hour first, the newest hour last", () => {
    const hours = hourlyMax([row(0, 3), row(23, 7)], NOW);

    expect(hours).toHaveLength(24);
    expect(hours[23]).toBe(3);
    expect(hours[0]).toBe(7);
    expect(hours.slice(1, 23).every((value) => value === 0)).toBe(true);
  });

  it("keeps the highest count of an hour", () => {
    expect(hourlyMax([row(2, 4), row(2, 9), row(2, 1)], NOW)[21]).toBe(9);
  });

  it("ignores checks without players, from the future and older than a day", () => {
    const hours = hourlyMax([row(1, null), { checkedAt: new Date(NOW + HOUR), details: { players: { max: 20, online: 5, sample: [] } } }, row(30, 8)], NOW);

    expect(hours.every((value) => value === 0)).toBe(true);
  });
});
