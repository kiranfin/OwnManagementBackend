import { BadRequestException } from "@nestjs/common";
import { parseHostPort, targetProblem, validateTarget } from "./check-target";

describe("targetProblem", () => {
  it("accepts web addresses with http or https only", () => {
    expect(targetProblem("http", "https://example.com/health")).toBeNull();
    expect(targetProblem("http", "http://localhost:4100/api/health")).toBeNull();
    expect(targetProblem("http", "ftp://example.com")).not.toBeNull();
    expect(targetProblem("http", "example.com")).not.toBeNull();
  });

  it("wants host and port for Minecraft and plain ports", () => {
    for (const kind of ["minecraft", "tcp"] as const) {
      expect(targetProblem(kind, "mc.example.com:25565")).toBeNull();
      expect(targetProblem(kind, "127.0.0.1:5432")).toBeNull();
      expect(targetProblem(kind, "[::1]:6379")).toBeNull();
      expect(targetProblem(kind, "mc.example.com")).not.toBeNull();
      expect(targetProblem(kind, "host:0")).not.toBeNull();
      expect(targetProblem(kind, "host:65536")).not.toBeNull();
      expect(targetProblem(kind, "bad host:25565")).not.toBeNull();
      expect(targetProblem(kind, "http://host:25565")).not.toBeNull();
    }
  });

  it("limits unit and container names to what the tools accept, never a leading dash", () => {
    expect(targetProblem("systemd", "minecraft")).toBeNull();
    expect(targetProblem("systemd", "getty@tty1.service")).toBeNull();
    expect(targetProblem("systemd", "a; reboot")).not.toBeNull();
    expect(targetProblem("systemd", "--help")).not.toBeNull();
    expect(targetProblem("docker", "mc_server-1")).toBeNull();
    expect(targetProblem("docker", "-rm")).not.toBeNull();
    expect(targetProblem("docker", "has space")).not.toBeNull();
  });
});

describe("validateTarget", () => {
  it("returns the trimmed target or throws 400 with the reason", () => {
    expect(validateTarget("tcp", "  127.0.0.1:5432 ")).toBe("127.0.0.1:5432");
    expect(() => validateTarget("tcp", "nonsense")).toThrow(BadRequestException);
  });
});

describe("parseHostPort", () => {
  it("splits host names, addresses and bracketed ipv6", () => {
    expect(parseHostPort("mc.example.com:25565")).toEqual({ host: "mc.example.com", port: 25565 });
    expect(parseHostPort("[::1]:6379")).toEqual({ host: "::1", port: 6379 });
    expect(parseHostPort("nope")).toBeNull();
  });
});
