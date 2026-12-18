import { runCheck, runChecks } from "./checks";

describe("runChecks", () => {
  afterEach(() => jest.restoreAllMocks());

  it("checks every service, tags the result with its id and leaves out the body preview", async () => {
    jest.spyOn(global, "fetch").mockImplementation(() => Promise.resolve(new Response("ok", { status: 200 })));
    const at = new Date("2026-12-16T12:00:00Z");

    const reports = await runChecks(
      [
        { expect: "2xx", healthUrl: "http://one.example.com/health", id: "a", timeoutMs: 1000 },
        { expect: "2xx", healthUrl: "http://two.example.com/health", id: "b", timeoutMs: 1000 }
      ],
      undefined,
      () => at
    );

    expect(reports.map((report) => report.serviceId)).toEqual(["a", "b"]);
    expect(reports[0]).toMatchObject({ checkedAt: at.toISOString(), ok: true, statusCode: 200 });
    expect(reports[0]).not.toHaveProperty("bodyPreview");
  });

  it("does nothing without services", async () => {
    await expect(runChecks([])).resolves.toEqual([]);
  });
});

describe("runCheck", () => {
  afterEach(() => jest.restoreAllMocks());

  it("treats a request without a kind as a web address, like backends before 0.14.0 send it", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(new Response("ok", { status: 200 }));

    await expect(runCheck({ expect: "2xx", healthUrl: "http://one.example.com/health", timeoutMs: 1000 }, { ports: null })).resolves.toMatchObject({ ok: true });
  });

  it("sends each kind to its check", async () => {
    await expect(runCheck({ expect: "2xx", healthUrl: "x", kind: "tcp", target: "localhost", timeoutMs: 1000 })).resolves.toMatchObject({ reason: "error" });
    await expect(runCheck({ expect: "2xx", healthUrl: "x", kind: "docker", target: "bad name", timeoutMs: 1000 })).resolves.toMatchObject({ error: "Ungültiger Container Name" });
    await expect(runCheck({ expect: "2xx", healthUrl: "x", kind: "systemd", target: "a b", timeoutMs: 1000 })).resolves.toMatchObject({ error: "Ungültiger Unit Name" });
    await expect(runCheck({ expect: "2xx", healthUrl: "x", kind: "minecraft", target: "127.0.0.1:25565", timeoutMs: 1000 }, { ports: new Set([80]) })).resolves.toMatchObject({
      reason: "process_missing"
    });
  });
});
