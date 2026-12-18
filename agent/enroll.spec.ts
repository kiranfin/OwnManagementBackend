import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BackendError } from "./client";
import { enroll, existingTokenFor, readHints, readMachineId, readTextFile, renderEnvFile } from "./enroll";

type Files = Record<string, string>;
const reader = (files: Files) => (path: string) => files[path] ?? null;

describe("readMachineId", () => {
  it("reads /etc/machine-id, then the dbus copy", () => {
    expect(readMachineId(reader({ "/etc/machine-id": "abc123" }), {}, "linux", "box")).toBe("abc123");
    expect(readMachineId(reader({ "/var/lib/dbus/machine-id": "def456" }), {}, "linux", "box")).toBe("def456");
  });

  it("lets OM_MACHINE_ID win and falls back to the host name outside Linux", () => {
    expect(readMachineId(reader({ "/etc/machine-id": "abc123" }), { OM_MACHINE_ID: "forced" }, "linux", "box")).toBe("forced");
    expect(readMachineId(reader({}), {}, "win32", "laptop")).toBe("win32-laptop");
  });

  it("has no id on a Linux machine without one", () => {
    expect(readMachineId(reader({}), {}, "linux", "box")).toBeNull();
  });
});

describe("readHints", () => {
  it("reads vendor and product name of a cloud server", () => {
    expect(readHints(reader({ "/sys/class/dmi/id/product_name": "vServer", "/sys/class/dmi/id/sys_vendor": "Hetzner" }))).toEqual({ model: "vServer", vendor: "Hetzner" });
  });

  it("falls back to the device tree model of a Raspberry Pi", () => {
    expect(readHints(reader({ "/proc/device-tree/model": "Raspberry Pi 4 Model B Rev 1.4" }))).toEqual({ model: "Raspberry Pi 4 Model B Rev 1.4", vendor: null });
  });

  it("does not crash when none of the files exist", () => {
    expect(readHints(reader({}))).toEqual({ model: null, vendor: null });
  });
});

describe("readTextFile", () => {
  it("strips the NUL byte of the device tree and gives null for a missing file", () => {
    const path = join(mkdtempSync(join(tmpdir(), "om-agent-")), "model");
    writeFileSync(path, "Raspberry Pi 5\0");

    expect(readTextFile(path)).toBe("Raspberry Pi 5");
    expect(readTextFile(join(tmpdir(), "om-agent-missing", "model"))).toBeNull();
  });
});

describe("renderEnvFile", () => {
  it("writes address and token and keeps a DOCKER_HOST line", () => {
    expect(renderEnvFile("https://om.example.com", "new", "OM_URL=https://old\nOM_TOKEN=old\nDOCKER_HOST=http://proxy:2375\n")).toBe(
      "OM_URL=https://om.example.com\nOM_TOKEN=new\nDOCKER_HOST=http://proxy:2375\n"
    );
    expect(renderEnvFile("https://om.example.com", "new", "")).toBe("OM_URL=https://om.example.com\nOM_TOKEN=new\n");
  });
});

describe("existingTokenFor", () => {
  it("returns the token only for the same backend, ignoring a trailing slash", () => {
    const existing = "OM_URL=https://om.example.com/\nOM_TOKEN=old\n";

    expect(existingTokenFor("https://om.example.com", existing)).toBe("old");
    expect(existingTokenFor("https://other.example.com", existing)).toBeUndefined();
    expect(existingTokenFor("https://om.example.com", "")).toBeUndefined();
    expect(existingTokenFor("https://om.example.com", "OM_URL=https://om.example.com\n")).toBeUndefined();
  });
});

describe("enroll", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "om-agent-"));

  afterEach(() => jest.restoreAllMocks());

  it("sends the code with the machine's facts and writes the settings", async () => {
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ name: "kiranfin", serverId: "s1", token: "t0ken" }), { status: 200 }));
    const path = join(dir(), "etc", "agent.env");
    process.env.OM_MACHINE_ID = "machine-1";

    await expect(enroll("https://om.example.com", "7KQ4MZ2P", path)).resolves.toBe("kiranfin");

    delete process.env.OM_MACHINE_ID;
    const sent = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string) as { code: string; machineId: string; info: { hostname: string }; hints: object };
    expect(fetchSpy.mock.calls[0][0]).toBe("https://om.example.com/api/agent/enroll");
    expect(sent).toMatchObject({ code: "7KQ4MZ2P", machineId: "machine-1" });
    expect(sent.info.hostname).toEqual(expect.any(String));
    expect(Object.keys(sent.hints).sort()).toEqual(["model", "vendor"]);
    expect(readFileSync(path, "utf8")).toBe("OM_URL=https://om.example.com\nOM_TOKEN=t0ken\n");
  });

  it("writes nothing when the backend refuses the code, and passes its reason on", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ message: "Der Befehl ist abgelaufen, hol dir in der App einen neuen" }), { status: 410 }));
    const path = join(dir(), "agent.env");
    process.env.OM_MACHINE_ID = "machine-1";

    const failure = enroll("https://om.example.com", "7KQ4MZ2P", path);

    await expect(failure).rejects.toBeInstanceOf(BackendError);
    await expect(failure).rejects.toMatchObject({ detail: "Der Befehl ist abgelaufen, hol dir in der App einen neuen", status: 410 });
    delete process.env.OM_MACHINE_ID;
    expect(existsSync(path)).toBe(false);
  });

  it("sends the token of an earlier install of the same backend so the agent can be shared", async () => {
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ name: "box", serverId: "s2", token: "new" }), { status: 200 }));
    const path = join(dir(), "agent.env");
    writeFileSync(path, "OM_URL=https://om.example.com\nOM_TOKEN=old\n");
    process.env.OM_MACHINE_ID = "machine-1";

    await enroll("https://om.example.com", "7KQ4MZ2P", path);

    delete process.env.OM_MACHINE_ID;
    expect(JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)).toMatchObject({ existingToken: "old" });
    expect(readFileSync(path, "utf8")).toBe("OM_URL=https://om.example.com\nOM_TOKEN=new\n");
  });

  it("sends no token when the old settings belong to another backend", async () => {
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ name: "box", serverId: "s2", token: "new" }), { status: 200 }));
    const path = join(dir(), "agent.env");
    writeFileSync(path, "OM_URL=https://elsewhere.example.com\nOM_TOKEN=old\n");
    process.env.OM_MACHINE_ID = "machine-1";

    await enroll("https://om.example.com", "7KQ4MZ2P", path);

    delete process.env.OM_MACHINE_ID;
    expect(JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)).not.toHaveProperty("existingToken");
  });
});
