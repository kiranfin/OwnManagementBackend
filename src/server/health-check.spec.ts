import { runHealthCheck, SLOW_MS } from "./health-check";

const target = { expect: "2xx" as const, healthUrl: "http://localhost:3000/api/health", timeoutMs: 1000 };

function respond(status: number, body: string) {
  jest.spyOn(global, "fetch").mockResolvedValue(new Response(body, { status }));
}

describe("runHealthCheck", () => {
  afterEach(() => jest.restoreAllMocks());

  it("reports a missing process without calling the url", async () => {
    const fetchSpy = jest.spyOn(global, "fetch");

    const result = await runHealthCheck(target, new Set([5432]));

    expect(result).toMatchObject({ ok: false, processRunning: false, reason: "process_missing" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("accepts any 2xx and fails other status codes", async () => {
    respond(201, "");
    await expect(runHealthCheck(target, null)).resolves.toMatchObject({ ok: true, statusCode: 201 });

    respond(503, "down");
    await expect(runHealthCheck(target, null)).resolves.toMatchObject({ bodyPreview: "down", ok: false, reason: "http_status" });
  });

  it("checks the body when json is expected", async () => {
    respond(200, JSON.stringify({ status: "OK" }));
    await expect(runHealthCheck({ ...target, expect: "json" }, null)).resolves.toMatchObject({ ok: true });

    respond(200, JSON.stringify({ status: "broken" }));
    await expect(runHealthCheck({ ...target, expect: "json" }, null)).resolves.toMatchObject({ reason: "unexpected_body" });
  });

  it("maps refused connections and timeouts", async () => {
    jest.spyOn(global, "fetch").mockRejectedValueOnce(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNREFUSED" } }));
    await expect(runHealthCheck(target, null)).resolves.toMatchObject({ reason: "refused" });

    jest.spyOn(global, "fetch").mockRejectedValueOnce(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    await expect(runHealthCheck(target, null)).resolves.toMatchObject({ error: "Keine Antwort nach 1 s", reason: "timeout" });
  });

  it("flags slow answers", async () => {
    const now = jest.spyOn(Date, "now");
    now.mockReturnValueOnce(0).mockReturnValueOnce(SLOW_MS + 1);
    respond(200, "ok");

    await expect(runHealthCheck(target, null)).resolves.toMatchObject({ ok: true, slow: true });
  });
});
