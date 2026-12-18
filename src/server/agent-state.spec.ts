import { needsNewerAgent, versionAtLeast } from "./agent-state";

describe("versionAtLeast", () => {
  it("compares major, minor and patch as numbers", () => {
    expect(versionAtLeast("1.4.0", "1.4.0")).toBe(true);
    expect(versionAtLeast("1.10.0", "1.4.0")).toBe(true);
    expect(versionAtLeast("2.0.0", "1.4.0")).toBe(true);
    expect(versionAtLeast("1.3.9", "1.4.0")).toBe(false);
    expect(versionAtLeast("0.9.0", "1.4.0")).toBe(false);
  });

  it("never accepts an unknown or broken version", () => {
    expect(versionAtLeast(null, "1.4.0")).toBe(false);
    expect(versionAtLeast("dev", "1.4.0")).toBe(false);
  });
});

describe("needsNewerAgent", () => {
  it("only asks for the new agent for kinds besides web addresses", () => {
    expect(needsNewerAgent("http", "1.3.0")).toBe(false);
    expect(needsNewerAgent("minecraft", "1.3.0")).toBe(true);
    expect(needsNewerAgent("docker", null)).toBe(true);
    expect(needsNewerAgent("tcp", "1.4.0")).toBe(false);
  });
});
