import { checkAddress, comparableAddresses, isPrivateAddress, normalizeIp, parseAddress } from "./server-address";

describe("parseAddress", () => {
  it("recognises IPv4, IPv6 and host names and lower cases them", () => {
    expect(parseAddress(" 203.0.113.7 ")).toEqual({ kind: "ipv4", normalized: "203.0.113.7" });
    expect(parseAddress("2001:DB8::1")).toEqual({ kind: "ipv6", normalized: "2001:db8::1" });
    expect(parseAddress("[2001:db8::1]")).toEqual({ kind: "ipv6", normalized: "2001:db8::1" });
    expect(parseAddress("KiranFin.DuckDNS.org")).toEqual({ kind: "hostname", normalized: "kiranfin.duckdns.org" });
    expect(parseAddress("raspberrypi")).toEqual({ kind: "hostname", normalized: "raspberrypi" });
    expect(parseAddress("example.com.")).toEqual({ kind: "hostname", normalized: "example.com" });
  });

  it("refuses everything that is not just a machine: schemes, paths, ports, spaces, bad labels, wrong numbers", () => {
    for (const input of ["", "   ", "https://example.com", "example.com/path", "example.com:8080", "exa mple.com", "-bad.example.com", "bad-.example.com", "a..b", "999.1.1.1", "1.2.3", "ex_ample.com", "x".repeat(64) + ".com"]) {
      expect(parseAddress(input).kind).toBe("invalid");
    }
  });
});

describe("isPrivateAddress", () => {
  it("is true for loopback, link local, home and carrier grade NAT ranges, also written as IPv4 mapped IPv6", () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.1.1", "172.16.0.1", "172.31.255.255", "192.168.178.20", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:192.168.1.5"]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
  });

  it("is false for public addresses and the edges of the private ranges", () => {
    for (const ip of ["203.0.113.7", "172.32.0.1", "172.15.0.1", "100.128.0.1", "192.169.0.1", "2001:db8::1", "::ffff:8.8.8.8"]) {
      expect(isPrivateAddress(ip)).toBe(false);
    }
  });
});

describe("normalizeIp and comparableAddresses", () => {
  it("unwraps IPv4 mapped IPv6 and drops private addresses from the comparison", () => {
    expect(normalizeIp("::FFFF:203.0.113.7")).toBe("203.0.113.7");
    expect(comparableAddresses(["203.0.113.7", "192.168.1.5", "fd00::1"])).toEqual(["203.0.113.7"]);
  });
});

describe("checkAddress", () => {
  it("answers an IP without asking DNS", async () => {
    const lookup = jest.fn();

    await expect(checkAddress("203.0.113.7", lookup)).resolves.toEqual({ found: true, kind: "ipv4", normalized: "203.0.113.7", private: false, resolved: ["203.0.113.7"] });
    await expect(checkAddress("192.168.1.5", lookup)).resolves.toMatchObject({ found: true, private: true });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("resolves a domain to its IPs once each", async () => {
    const lookup = jest.fn(() => Promise.resolve(["203.0.113.7", "203.0.113.7", "::ffff:203.0.113.8"]));

    await expect(checkAddress("Kiranfin.duckdns.org", lookup)).resolves.toEqual({
      found: true,
      kind: "hostname",
      normalized: "kiranfin.duckdns.org",
      private: false,
      resolved: ["203.0.113.7", "203.0.113.8"]
    });
    expect(lookup).toHaveBeenCalledWith("kiranfin.duckdns.org");
  });

  it("marks a domain that points into a private network, and one that does not resolve", async () => {
    await expect(checkAddress("nas.local", () => Promise.resolve(["192.168.1.9"]))).resolves.toMatchObject({ found: true, private: true });
    await expect(checkAddress("nope.example.com", () => Promise.resolve([]))).resolves.toMatchObject({ found: false, private: false, resolved: [] });
  });

  it("does not look anything up for a malformed address", async () => {
    const lookup = jest.fn();

    await expect(checkAddress("https://x.de", lookup)).resolves.toMatchObject({ found: false, kind: "invalid", resolved: [] });
    expect(lookup).not.toHaveBeenCalled();
  });
});
