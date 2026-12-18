import { localPort } from "./local-port";

describe("localPort", () => {
  it("reads the port of local web addresses", () => {
    expect(localPort("http", "http://localhost:3000/api/health")).toBe(3000);
    expect(localPort("http", "https://127.0.0.1/health")).toBe(443);
    expect(localPort("http", "https://example.com:3000/health")).toBeNull();
    expect(localPort("http", "nonsense")).toBeNull();
  });

  it("reads host and port targets of Minecraft and plain ports", () => {
    expect(localPort("minecraft", "127.0.0.1:25565")).toBe(25565);
    expect(localPort("tcp", "localhost:5432")).toBe(5432);
    expect(localPort("tcp", "db.example.com:5432")).toBeNull();
  });

  it("has no port for units and containers", () => {
    expect(localPort("systemd", "minecraft")).toBeNull();
    expect(localPort("docker", "mc")).toBeNull();
  });
});
