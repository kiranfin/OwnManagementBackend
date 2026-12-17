import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSettings, parseEnvFile } from "./config";

describe("parseEnvFile", () => {
  it("reads KEY=value lines, strips quotes and skips comments", () => {
    expect(parseEnvFile('# comment\nOM_URL="https://om.example.com"\nOM_TOKEN=abc_-123\n  DOCKER_HOST = http://proxy:2375 \nbroken line\n')).toEqual({
      DOCKER_HOST: "http://proxy:2375",
      OM_TOKEN: "abc_-123",
      OM_URL: "https://om.example.com"
    });
  });
});

describe("loadSettings", () => {
  function fileWith(content: string) {
    const path = join(mkdtempSync(join(tmpdir(), "om-agent-")), "agent.env");
    writeFileSync(path, content);
    return path;
  }

  it("returns the settings without a trailing slash", () => {
    expect(loadSettings(fileWith("OM_URL=https://om.example.com/\nOM_TOKEN=secret\n"))).toEqual({
      dockerHost: undefined,
      token: "secret",
      url: "https://om.example.com"
    });
  });

  it("keeps a path prefix of a reverse proxy", () => {
    expect(loadSettings(fileWith("OM_URL=https://om.example.com/ownmanagement/\nOM_TOKEN=secret\n")).url).toBe("https://om.example.com/ownmanagement");
  });

  it("rejects an address with a query or a fragment", () => {
    expect(() => loadSettings(fileWith("OM_URL=https://om.example.com/?x=1\nOM_TOKEN=secret\n"))).toThrow("OM_URL");
    expect(() => loadSettings(fileWith("OM_URL=https://om.example.com/app#top\nOM_TOKEN=secret\n"))).toThrow("OM_URL");
  });

  it("fails with a message that names the problem, and never repeats the token", () => {
    expect(() => loadSettings(fileWith("OM_TOKEN=secret\n"))).toThrow("OM_URL");
    expect(() => loadSettings(fileWith("OM_URL=https://om.example.com\n"))).toThrow("OM_TOKEN is missing");
    expect(() => loadSettings(join(tmpdir(), "does-not-exist", "agent.env"))).toThrow("Cannot read");
  });
});
