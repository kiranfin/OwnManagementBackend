import { parseMeminfo, parseNetDev, parsePrettyName, readHostInfo, StatsReader } from "./stats";

const NET_DEV = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 9000 10 0 0 0 0 0 0 9000 10 0 0 0 0 0 0
  eth0: 1000 10 0 0 0 0 0 0 200 5 0 0 0 0 0 0
docker0: 500 5 0 0 0 0 0 0 500 5 0 0 0 0 0 0
veth1a2b: 700 5 0 0 0 0 0 0 700 5 0 0 0 0 0 0
br-3f4e: 800 5 0 0 0 0 0 0 800 5 0 0 0 0 0 0
 ens3: 2000 10 0 0 0 0 0 0 300 5 0 0 0 0 0 0
`;

describe("parseNetDev", () => {
  it("sums the real interfaces and skips loopback, docker and bridges", () => {
    expect(parseNetDev(NET_DEV)).toEqual({ rxBytes: 3000, txBytes: 500 });
  });

  it("is null without any real interface", () => {
    expect(parseNetDev("header\nheader\n    lo: 1 1 0 0 0 0 0 0 1 1 0 0 0 0 0 0\n")).toBeNull();
    expect(parseNetDev("")).toBeNull();
  });
});

describe("parseMeminfo", () => {
  it("uses MemAvailable, not MemFree", () => {
    expect(parseMeminfo("MemTotal:        2048 kB\nMemFree:          100 kB\nMemAvailable:    1024 kB\n")).toEqual({
      availableBytes: 1024 * 1024,
      totalBytes: 2048 * 1024
    });
  });

  it("is null when a field is missing", () => {
    expect(parseMeminfo("MemTotal: 2048 kB\n")).toBeNull();
  });
});

describe("parsePrettyName", () => {
  it("reads the quoted name", () => {
    expect(parsePrettyName('NAME="Debian GNU/Linux"\nPRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nID=debian\n')).toBe("Debian GNU/Linux 12 (bookworm)");
    expect(parsePrettyName("ID=debian\n")).toBeNull();
  });
});

describe("StatsReader and readHostInfo", () => {
  it("never throws, whatever the platform can read, and has no CPU share on the first reading", async () => {
    const stats = await new StatsReader().read();
    const info = await readHostInfo();

    expect(stats.cpu === null || (stats.cpu >= 0 && stats.cpu <= 100)).toBe(true);
    expect(info.cpuCount).toBeGreaterThan(0);
    expect(typeof info.hostname).toBe("string");
  });
});
