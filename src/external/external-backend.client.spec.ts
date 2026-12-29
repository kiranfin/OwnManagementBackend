import { ExternalBackend, ExternalBackendClient } from "./external-backend.client";

const BACKEND: ExternalBackend = { headers: { "X-App-Key": "key-1" }, label: "CoC", url: "https://coc.example.com" };

function answer(status: number, body: unknown) {
  return jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe("ExternalBackendClient", () => {
  const client = new ExternalBackendClient();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("sends the key and returns the body", async () => {
    const fetchSpy = answer(200, { name: "Alex" });

    await expect(client.get(BACKEND, "/v1/players/2PP0")).resolves.toEqual({ name: "Alex" });
    expect(fetchSpy).toHaveBeenCalledWith("https://coc.example.com/v1/players/2PP0", expect.objectContaining({ headers: { Accept: "application/json", "X-App-Key": "key-1" } }));
  });

  it("says that a backend without address is not set up", async () => {
    await expect(client.get({ label: "CoC", url: undefined }, "/x")).rejects.toMatchObject({ response: { error: { code: "notConfigured" } }, status: 503 });
  });

  it("passes the code and status of the other backend on", async () => {
    answer(403, { error: { code: "privateWarLog", message: "private" } });

    await expect(client.get(BACKEND, "/x")).rejects.toMatchObject({ response: { error: { code: "privateWarLog" } }, status: 403 });
  });

  it("never answers 401, the app would renew its session", async () => {
    answer(401, {});

    await expect(client.get(BACKEND, "/x")).rejects.toMatchObject({ response: { error: { code: "unauthorized" } }, status: 502 });
  });

  it("reports an unreachable backend", async () => {
    jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("fetch failed"));

    await expect(client.get(BACKEND, "/x")).rejects.toMatchObject({ response: { error: { code: "upstream" } }, status: 502 });
  });
});
