import { compareVersions, RELEASE_VERSION_PATTERN } from "./release-version";

describe("compareVersions", () => {
  it("compares the parts as numbers", () => {
    expect(compareVersions("0.31.10", "0.31.9")).toBeGreaterThan(0);
    expect(compareVersions("0.31.9", "0.32.0")).toBeLessThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
  });
});

describe("RELEASE_VERSION_PATTERN", () => {
  it("only takes plain versions", () => {
    expect(RELEASE_VERSION_PATTERN.test("0.31.7")).toBe(true);
    for (const value of ["0.31", "0.31.7-2", "v0.31.7", "../0.31.7", "01.0.0"]) {
      expect(RELEASE_VERSION_PATTERN.test(value)).toBe(false);
    }
  });
});
