import { BackendClient, BackendError, backoffDelay } from "./client";

describe("backoffDelay", () => {
  it("doubles from one second and stops at a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(backoffDelay)).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]);
  });
});

describe("BackendClient", () => {
  afterEach(() => jest.restoreAllMocks());

  it("sends the token as bearer and parses the answer", async () => {
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));

    await expect(new BackendClient("https://om.example.com", "secret").pollCommands()).resolves.toEqual([]);

    expect(fetchSpy.mock.calls[0][0]).toBe("https://om.example.com/api/agent/commands");
    expect((fetchSpy.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe("Bearer secret");
  });

  it("names a rejected token without printing it", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(new Response("{}", { status: 401 }));

    const failure = new BackendClient("https://om.example.com", "secret").pollCommands();

    await expect(failure).rejects.toBeInstanceOf(BackendError);
    await expect(failure).rejects.toMatchObject({ status: 401 });
    await expect(failure).rejects.not.toThrow("secret");
  });

  it("reports a network failure without a status", async () => {
    jest.spyOn(global, "fetch").mockRejectedValue(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }));

    await expect(new BackendClient("https://om.example.com", "secret").pollCommands()).rejects.toMatchObject({
      message: expect.stringContaining("ECONNREFUSED"),
      status: null
    });
  });
});
