import { runChecks } from "./checks";

describe("runChecks", () => {
  afterEach(() => jest.restoreAllMocks());

  it("checks every service, tags the result with its id and leaves out the body preview", async () => {
    jest.spyOn(global, "fetch").mockImplementation(() => Promise.resolve(new Response("ok", { status: 200 })));
    const at = new Date("2026-12-16T12:00:00Z");

    const reports = await runChecks(
      [
        { expect: "2xx", healthUrl: "https://one.example.com/health", id: "a", timeoutMs: 1000 },
        { expect: "2xx", healthUrl: "https://two.example.com/health", id: "b", timeoutMs: 1000 }
      ],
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
