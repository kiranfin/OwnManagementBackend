import { runHttpCheck } from "./check-http";
import { SLOW_MS } from "./check-result";

const target = { expect: "2xx" as const, options: null, timeoutMs: 1000, url: "http://localhost:3000/api/health" };

function respond(status: number, body: string) {
  jest.spyOn(global, "fetch").mockResolvedValue(new Response(body, { status }));
}

describe("runHttpCheck", () => {
  afterEach(() => jest.restoreAllMocks());

  it("reports a missing process without calling the url", async () => {
    const fetchSpy = jest.spyOn(global, "fetch");

    const result = await runHttpCheck(target, new Set([5432]));

    expect(result).toMatchObject({ ok: false, processRunning: false, reason: "process_missing" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("accepts any 2xx and fails other status codes", async () => {
    respond(201, "");
    await expect(runHttpCheck(target, null)).resolves.toMatchObject({ ok: true, statusCode: 201 });

    respond(503, "down");
    await expect(runHttpCheck(target, null)).resolves.toMatchObject({ bodyPreview: "down", ok: false, reason: "http_status" });
  });

  it("checks the body when json is expected", async () => {
    respond(200, JSON.stringify({ status: "OK" }));
    await expect(runHttpCheck({ ...target, expect: "json" }, null)).resolves.toMatchObject({ ok: true });

    respond(200, JSON.stringify({ status: "broken" }));
    await expect(runHttpCheck({ ...target, expect: "json" }, null)).resolves.toMatchObject({ reason: "unexpected_body" });
  });

  it("maps refused connections and timeouts", async () => {
    jest.spyOn(global, "fetch").mockRejectedValueOnce(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNREFUSED" } }));
    await expect(runHttpCheck(target, null)).resolves.toMatchObject({ reason: "refused" });

    jest.spyOn(global, "fetch").mockRejectedValueOnce(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    await expect(runHttpCheck(target, null)).resolves.toMatchObject({ error: "Keine Antwort nach 1 s", reason: "timeout" });
  });

  it("flags slow answers", async () => {
    const now = jest.spyOn(Date, "now");
    now.mockReturnValueOnce(0).mockReturnValueOnce(SLOW_MS + 1);
    respond(200, "ok");

    await expect(runHttpCheck(target, null)).resolves.toMatchObject({ ok: true, slow: true });
  });

  it("follows redirects only when asked to and says where they led", async () => {
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response("ok", { status: 200 }));

    await runHttpCheck(target, null);
    expect(fetchSpy).toHaveBeenLastCalledWith(target.url, expect.objectContaining({ redirect: "manual" }));

    const redirected = Object.defineProperties(new Response("ok", { status: 200 }), {
      redirected: { value: true },
      url: { value: "http://localhost:3000/login" }
    });
    fetchSpy.mockResolvedValue(redirected);

    const result = await runHttpCheck({ ...target, options: { followRedirects: true } }, null);
    expect(fetchSpy).toHaveBeenLastCalledWith(target.url, expect.objectContaining({ redirect: "follow" }));
    expect(result.details).toEqual({ redirectedTo: "http://localhost:3000/login" });
  });

  it("reads the certificate of https addresses and leaves it out for http", async () => {
    respond(200, "ok");
    const readCert = jest.fn().mockResolvedValue("2027-03-01T12:00:00.000Z");

    const secure = await runHttpCheck({ ...target, url: "https://example.com/health" }, null, readCert);
    expect(readCert).toHaveBeenCalledWith("example.com", 443);
    expect(secure.details).toEqual({ certExpiresAt: "2027-03-01T12:00:00.000Z" });

    readCert.mockClear();
    respond(200, "ok");
    const plain = await runHttpCheck(target, null, readCert);
    expect(readCert).not.toHaveBeenCalled();
    expect(plain.details).toBeNull();
  });
});
