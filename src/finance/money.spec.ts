import { toBasisPoints, toCents } from "./money";

describe("toCents", () => {
  it("reads decimal strings without float error", () => {
    expect(toCents("1234.56")).toBe(123456);
    expect(toCents("0.1")).toBe(10);
    expect(toCents("-0.05")).toBe(-5);
    expect(toCents("19.999")).toBe(2000);
    expect(toCents("7")).toBe(700);
  });

  it("reads numbers", () => {
    expect(toCents(12.34)).toBe(1234);
    expect(toCents(-2348.17)).toBe(-234817);
  });

  it("keeps unknown values unknown instead of zero", () => {
    expect(toCents(null)).toBeNull();
    expect(toCents(undefined)).toBeNull();
    expect(toCents("")).toBeNull();
    expect(toCents("abc")).toBeNull();
    expect(toCents(Number.NaN)).toBeNull();
  });
});

describe("toBasisPoints", () => {
  it("converts ratios and percent", () => {
    expect(toBasisPoints("0.008", "ratio")).toBe(80);
    expect(toBasisPoints(0.8, "percent")).toBe(80);
    expect(toBasisPoints(null, "ratio")).toBeNull();
  });
});
