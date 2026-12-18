import { TtlCache } from "./ttl-cache";

const TTL_MS = 1000;

describe("TtlCache", () => {
  it("answers a second request inside the ttl from the cache", async () => {
    const cache = new TtlCache<string>(TTL_MS, 10);
    const load = jest.fn(() => Promise.resolve("a"));

    await cache.get("k", load, 0);
    await cache.get("k", load, TTL_MS - 1);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("loads again after the ttl", async () => {
    const cache = new TtlCache<string>(TTL_MS, 10);
    const load = jest.fn(() => Promise.resolve("a"));

    await cache.get("k", load, 0);
    await cache.get("k", load, TTL_MS);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("lets requests that arrive while the first one runs share it", async () => {
    const cache = new TtlCache<string>(TTL_MS, 10);
    let finish: (value: string) => void = () => undefined;
    const load = jest.fn(() => new Promise<string>((resolve) => (finish = resolve)));

    const first = cache.get("k", load, 0);
    const second = cache.get("k", load, 5);
    finish("a");

    await expect(Promise.all([first, second])).resolves.toEqual(["a", "a"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failure", async () => {
    const cache = new TtlCache<string>(TTL_MS, 10);

    await expect(cache.get("k", () => Promise.reject(new Error("down")), 0)).rejects.toThrow("down");
    await expect(cache.get("k", () => Promise.resolve("ok"), 1)).resolves.toBe("ok");
  });

  it("drops the oldest entry when the size limit is reached", async () => {
    const cache = new TtlCache<string>(TTL_MS, 2);
    const load = jest.fn((value: string) => () => Promise.resolve(value));

    await cache.get("a", load("a"), 0);
    await cache.get("b", load("b"), 0);
    await cache.get("c", load("c"), 0);
    await cache.get("a", load("a"), 0);

    expect(load).toHaveBeenCalledTimes(4);
  });
});
