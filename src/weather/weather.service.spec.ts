import { BadGatewayException } from "@nestjs/common";
import { WeatherService } from "./weather.service";

const providerAnswer = { latitude: 48.78, longitude: 9.18, hourly: { time: [] }, daily: { time: [] } };

function answer(body: unknown, ok = true) {
  return Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) } as Response);
}

describe("WeatherService forecast cache", () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  let service: WeatherService;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, "fetch").mockImplementation(() => answer(providerAnswer));
    service = new WeatherService();
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  it("asks the provider once for the same place within the cache time", async () => {
    await service.getForecast({ latitude: 48.7758, longitude: 9.1829 });
    await service.getForecast({ latitude: 48.7761, longitude: 9.1831 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shares one provider call between requests that run at the same time", async () => {
    await Promise.all([
      service.getForecast({ latitude: 48.78, longitude: 9.18 }),
      service.getForecast({ latitude: 48.78, longitude: 9.18 })
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the label of each request although the data is shared", async () => {
    const first = await service.getForecast({ latitude: 48.78, longitude: 9.18, label: "Stuttgart" });
    const second = await service.getForecast({ latitude: 48.78, longitude: 9.18 });

    expect(first.location.label).toBe("Stuttgart");
    expect(second.location.label).toBeNull();
  });

  it("uses separate entries for other places and other forecast lengths", async () => {
    await service.getForecast({ latitude: 48.78, longitude: 9.18 });
    await service.getForecast({ latitude: 52.52, longitude: 13.4 });
    await service.getForecast({ latitude: 48.78, longitude: 9.18, forecastHours: 24 });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not keep a failed provider call", async () => {
    fetchMock.mockImplementationOnce(() => answer({ error: true, reason: "down" }, false));

    await expect(service.getForecast({ latitude: 48.78, longitude: 9.18 })).rejects.toBeInstanceOf(
      BadGatewayException
    );
    await expect(service.getForecast({ latitude: 48.78, longitude: 9.18 })).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
