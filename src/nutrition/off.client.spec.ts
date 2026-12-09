import { BadGatewayException, ServiceUnavailableException } from "@nestjs/common";
import { OffClient } from "./off.client";

const hit = { code: "1", nutriments: { "energy-kcal_100g": 100 }, product_name: "Haferflocken" };
const answer = (body: unknown, status = 200) => ({ json: () => Promise.resolve(body), ok: status >= 200 && status < 300, status }) as Response;

describe("OffClient", () => {
  afterEach(() => jest.restoreAllMocks());

  it("serves a repeated search from the cache", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(answer({ hits: [hit], page_count: 2 }));
    const client = new OffClient();

    const first = await client.search("Haferflocken", 1);
    const second = await client.search("  haferflocken ", 1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(first).toMatchObject({ foods: [{ name: "Haferflocken", offCode: "1" }], hasMore: true });
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ "User-Agent": "OwnManagement/0.5 (private app)" });
  });

  it("stops after 8 uncached searches in a minute", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(answer({ hits: [] }));
    const client = new OffClient();

    for (let index = 0; index < 8; index++) await client.search(`q${index}`, 1);

    await expect(client.search("q9", 1)).rejects.toThrow(ServiceUnavailableException);
  });

  it("maps upstream errors to a bad gateway and does not cache them", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValueOnce(answer({}, 500)).mockResolvedValueOnce(answer({ hits: [hit] }));
    const client = new OffClient();

    await expect(client.search("hafer", 1)).rejects.toThrow(BadGatewayException);
    await expect(client.search("hafer", 1)).resolves.toMatchObject({ foods: [{ offCode: "1" }] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null for an unknown barcode", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(answer({ status: 0 }, 404));

    await expect(new OffClient().getProduct("999")).resolves.toBeNull();
  });

  it("reads a product by barcode", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(answer({ product: { nutriments: hit.nutriments, product_name: "Nutella" }, status: 1 }));

    await expect(new OffClient().getProduct("4008400402222")).resolves.toMatchObject({ name: "Nutella", offCode: "4008400402222" });
  });
});
