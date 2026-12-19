import { AttemptLimiter } from "./attempt-limiter";

describe("AttemptLimiter", () => {
  it("allows the given number of tries and then refuses", () => {
    const limiter = new AttemptLimiter(3, 1000);

    expect([limiter.take("a", 0), limiter.take("a", 1), limiter.take("a", 2), limiter.take("a", 3)]).toEqual([true, true, true, false]);
  });

  it("counts every key on its own", () => {
    const limiter = new AttemptLimiter(1, 1000);

    expect(limiter.take("a", 0)).toBe(true);
    expect(limiter.take("b", 0)).toBe(true);
  });

  it("allows again once the window has passed", () => {
    const limiter = new AttemptLimiter(1, 1000);

    limiter.take("a", 0);

    expect(limiter.take("a", 999)).toBe(false);
    expect(limiter.take("a", 1000)).toBe(true);
  });

  it("gives the tries back after a reset", () => {
    const limiter = new AttemptLimiter(1, 1000);

    limiter.take("a", 0);
    limiter.reset("a");

    expect(limiter.take("a", 1)).toBe(true);
  });
});
