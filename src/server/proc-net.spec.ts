import { localPort } from "./proc-net";

describe("localPort", () => {
  it("reads the port of local addresses", () => {
    expect(localPort("http://localhost:3000/api/health")).toBe(3000);
    expect(localPort("http://[::1]:8080/")).toBe(8080);
    expect(localPort("https://127.0.0.1/health")).toBe(443);
    expect(localPort("http://0.0.0.0/health")).toBe(80);
  });

  it("returns null for remote hosts and broken urls", () => {
    expect(localPort("https://example.com:3000/health")).toBeNull();
    expect(localPort("nonsense")).toBeNull();
  });
});
