import { optionsOf, pickOptions, withDefaults } from "./check-options";

describe("pickOptions", () => {
  it("keeps only what the kind reads", () => {
    const all = { certWarnDays: 7, followRedirects: true, restartWarnPerHour: 5, trackPlayers: false };

    expect(pickOptions("http", all)).toEqual({ certWarnDays: 7, followRedirects: true });
    expect(pickOptions("minecraft", all)).toEqual({ trackPlayers: false });
    expect(pickOptions("docker", all)).toEqual({ restartWarnPerHour: 5 });
    expect(pickOptions("systemd", all)).toEqual({ restartWarnPerHour: 5 });
  });

  it("is null when nothing is left", () => {
    expect(pickOptions("tcp", { followRedirects: true })).toBeNull();
    expect(pickOptions("http", {})).toBeNull();
    expect(pickOptions("http", null)).toBeNull();
  });
});

describe("withDefaults", () => {
  it("fills in the default of each kind and lets stored values win", () => {
    expect(withDefaults("http", {})).toEqual({ certWarnDays: 14, followRedirects: false });
    expect(withDefaults("http", { certWarnDays: 0 })).toEqual({ certWarnDays: 0, followRedirects: false });
    expect(withDefaults("minecraft", {})).toEqual({ trackPlayers: true });
    expect(withDefaults("docker", {})).toEqual({ restartWarnPerHour: 3 });
    expect(withDefaults("tcp", { followRedirects: true })).toEqual({});
  });
});

describe("optionsOf", () => {
  it("reads stored json and survives anything else", () => {
    expect(optionsOf({ trackPlayers: true })).toEqual({ trackPlayers: true });
    expect(optionsOf(null)).toEqual({});
    expect(optionsOf([1])).toEqual({});
  });
});
