import { parseHostPort } from "./host-port";

describe("parseHostPort", () => {
  it("reads host names, addresses and bracketed ipv6", () => {
    expect(parseHostPort("mc.example.com:25565")).toEqual({ host: "mc.example.com", port: 25565 });
    expect(parseHostPort("127.0.0.1:5432")).toEqual({ host: "127.0.0.1", port: 5432 });
    expect(parseHostPort("[::1]:6379")).toEqual({ host: "::1", port: 6379 });
  });

  it("uses the default port only when there is one", () => {
    expect(parseHostPort("mc.example.com", 25565)).toEqual({ host: "mc.example.com", port: 25565 });
    expect(parseHostPort("mc.example.com")).toBeNull();
  });

  it("rejects ports out of range and text that is no address", () => {
    expect(parseHostPort("host:0")).toBeNull();
    expect(parseHostPort("host:70000")).toBeNull();
    expect(parseHostPort("two words:1")).toBeNull();
    expect(parseHostPort("")).toBeNull();
  });
});
