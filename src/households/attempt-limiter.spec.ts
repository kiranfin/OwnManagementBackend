import { HttpException } from "@nestjs/common";
import { AttemptLimiter } from "./attempt-limiter";

describe("AttemptLimiter", () => {
  it("allows the limit and blocks the next attempt with a German message", () => {
    const now = 0;
    const limiter = new AttemptLimiter(3, 1000, () => now);

    for (let index = 0; index < 3; index += 1) limiter.consume("u1");

    expect(() => limiter.consume("u1")).toThrow(HttpException);
    expect(() => limiter.consume("u1")).toThrow("Zu viele Versuche. Warte ein paar Minuten.");
    expect(() => limiter.consume("u2")).not.toThrow();
  });

  it("lets the user try again after the window passed", () => {
    let now = 0;
    const limiter = new AttemptLimiter(1, 1000, () => now);

    limiter.consume("u1");
    expect(() => limiter.consume("u1")).toThrow(HttpException);

    now = 1001;
    expect(() => limiter.consume("u1")).not.toThrow();
  });
});
