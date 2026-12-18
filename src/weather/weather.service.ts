import { BadGatewayException, Injectable } from "@nestjs/common";
import { TtlCache } from "../common/ttl-cache";
import { WeatherForecastQueryDto } from "./dto/weather-forecast-query.dto";
import { WeatherLocationSearchQueryDto } from "./dto/weather-location-search-query.dto";

const FORECAST_API_URL = "https://api.open-meteo.com/v1/forecast";
const GEOCODING_API_URL = "https://geocoding-api.open-meteo.com/v1/search";
const REQUEST_TIMEOUT_MS = 8000;
/** Forecasts change slowly, so ten minutes of reuse saves most provider calls. */
const FORECAST_CACHE_TTL_MS = 10 * 60 * 1000;
const FORECAST_CACHE_MAX_ENTRIES = 200;
/** Two decimals are about one kilometre, finer than the provider's own grid. */
const COORDINATE_DECIMALS = 2;

const CURRENT_VARIABLES = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "weather_code",
  "cloud_cover",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m"
];

const HOURLY_VARIABLES = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "precipitation_probability",
  "precipitation",
  "rain",
  "showers",
  "snowfall",
  "weather_code",
  "cloud_cover",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "uv_index",
  "is_day"
];

const DAILY_VARIABLES = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "sunrise",
  "sunset",
  "uv_index_max",
  "precipitation_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max"
];

type NullableNumberArray = Array<number | null>;

type OpenMeteoCurrent = {
  apparent_temperature?: number | null;
  cloud_cover?: number | null;
  interval?: number;
  is_day?: number | null;
  precipitation?: number | null;
  relative_humidity_2m?: number | null;
  temperature_2m?: number | null;
  time?: string;
  weather_code?: number | null;
  wind_direction_10m?: number | null;
  wind_gusts_10m?: number | null;
  wind_speed_10m?: number | null;
};

type OpenMeteoHourly = {
  apparent_temperature?: NullableNumberArray;
  cloud_cover?: NullableNumberArray;
  is_day?: NullableNumberArray;
  precipitation?: NullableNumberArray;
  precipitation_probability?: NullableNumberArray;
  rain?: NullableNumberArray;
  relative_humidity_2m?: NullableNumberArray;
  showers?: NullableNumberArray;
  snowfall?: NullableNumberArray;
  temperature_2m?: NullableNumberArray;
  time?: string[];
  uv_index?: NullableNumberArray;
  weather_code?: NullableNumberArray;
  wind_direction_10m?: NullableNumberArray;
  wind_gusts_10m?: NullableNumberArray;
  wind_speed_10m?: NullableNumberArray;
};

type OpenMeteoDaily = {
  precipitation_probability_max?: NullableNumberArray;
  precipitation_sum?: NullableNumberArray;
  sunrise?: string[];
  sunset?: string[];
  temperature_2m_max?: NullableNumberArray;
  temperature_2m_min?: NullableNumberArray;
  time?: string[];
  uv_index_max?: NullableNumberArray;
  weather_code?: NullableNumberArray;
  wind_speed_10m_max?: NullableNumberArray;
};

type OpenMeteoForecastResponse = {
  current?: OpenMeteoCurrent;
  current_units?: Record<string, string>;
  daily?: OpenMeteoDaily;
  daily_units?: Record<string, string>;
  elevation?: number;
  generationtime_ms?: number;
  hourly?: OpenMeteoHourly;
  hourly_units?: Record<string, string>;
  latitude: number;
  longitude: number;
  timezone?: string;
  timezone_abbreviation?: string;
  utc_offset_seconds?: number;
};

type OpenMeteoGeocodingLocation = {
  admin1?: string;
  admin2?: string;
  admin3?: string;
  admin4?: string;
  country?: string;
  country_code?: string;
  elevation?: number;
  id: number;
  latitude: number;
  longitude: number;
  name: string;
  population?: number;
  postcodes?: string[];
  timezone?: string;
};

type OpenMeteoGeocodingResponse = {
  results?: OpenMeteoGeocodingLocation[];
};

type OpenMeteoError = {
  error: true;
  reason?: string;
};

type WeatherHour = ReturnType<WeatherService["mapHourlyForecast"]>[number];

@Injectable()
export class WeatherService {
  private readonly forecastCache = new TtlCache<OpenMeteoForecastResponse>(
    FORECAST_CACHE_TTL_MS,
    FORECAST_CACHE_MAX_ENTRIES
  );

  async getForecast(query: WeatherForecastQueryDto) {
    const forecastHours = query.forecastHours ?? 48;
    const data = await this.forecastCache.get(this.forecastCacheKey(query, forecastHours), () =>
      this.fetchForecast(query, forecastHours)
    );
    const hourly = this.mapHourlyForecast(data.hourly);

    return {
      provider: "open-meteo",
      generatedAt: new Date().toISOString(),
      location: {
        label: query.label ?? null,
        latitude: data.latitude,
        longitude: data.longitude,
        elevationM: data.elevation ?? null,
        timezone: data.timezone ?? null,
        timezoneAbbreviation: data.timezone_abbreviation ?? null
      },
      units: {
        temperature: "celsius",
        windSpeed: "km/h",
        precipitation: "mm",
        snowfall: "cm",
        uvIndex: "index"
      },
      current: this.mapCurrentConditions(data.current, hourly),
      hourly,
      daily: this.mapDailyForecast(data.daily)
    };
  }

  private forecastCacheKey(query: WeatherForecastQueryDto, forecastHours: number) {
    return [
      query.latitude.toFixed(COORDINATE_DECIMALS),
      query.longitude.toFixed(COORDINATE_DECIMALS),
      forecastHours
    ].join(",");
  }

  private fetchForecast(query: WeatherForecastQueryDto, forecastHours: number) {
    const url = new URL(FORECAST_API_URL);

    url.searchParams.set("latitude", String(query.latitude));
    url.searchParams.set("longitude", String(query.longitude));
    url.searchParams.set("current", CURRENT_VARIABLES.join(","));
    url.searchParams.set("hourly", HOURLY_VARIABLES.join(","));
    url.searchParams.set("daily", DAILY_VARIABLES.join(","));
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("forecast_hours", String(forecastHours));
    url.searchParams.set("temperature_unit", "celsius");
    url.searchParams.set("wind_speed_unit", "kmh");
    url.searchParams.set("precipitation_unit", "mm");

    return this.fetchJson<OpenMeteoForecastResponse>(url);
  }

  async searchLocations(query: WeatherLocationSearchQueryDto) {
    const url = new URL(GEOCODING_API_URL);

    url.searchParams.set("name", query.query);
    url.searchParams.set("count", String(query.count ?? 8));
    url.searchParams.set("language", query.language ?? "de");
    url.searchParams.set("format", "json");

    if (query.countryCode) {
      url.searchParams.set("countryCode", query.countryCode);
    }

    const data = await this.fetchJson<OpenMeteoGeocodingResponse>(url);

    return {
      provider: "open-meteo",
      query: query.query,
      locations: (data.results ?? []).map((location) => ({
        id: String(location.id),
        name: location.name,
        displayName: this.formatDisplayName(location),
        latitude: location.latitude,
        longitude: location.longitude,
        elevationM: location.elevation ?? null,
        timezone: location.timezone ?? null,
        country: location.country ?? null,
        countryCode: location.country_code ?? null,
        admin1: location.admin1 ?? null,
        population: location.population ?? null,
        postcodes: location.postcodes ?? []
      }))
    };
  }

  private mapCurrentConditions(current: OpenMeteoCurrent | undefined, hourly: WeatherHour[]) {
    if (!current?.time) {
      return null;
    }

    const currentTime = current.time;
    const matchingHour = hourly.find((hour) => hour.time >= currentTime) ?? hourly[0] ?? null;
    const weatherCode = this.toNullableNumber(current.weather_code);

    return {
      time: currentTime,
      temperatureC: this.toNullableNumber(current.temperature_2m),
      apparentTemperatureC: this.toNullableNumber(current.apparent_temperature),
      relativeHumidityPercent: this.toNullableNumber(current.relative_humidity_2m),
      precipitationMm: this.toNullableNumber(current.precipitation),
      weatherCode,
      weatherLabel: this.getWeatherLabel(weatherCode),
      cloudCoverPercent: this.toNullableNumber(current.cloud_cover),
      windSpeedKmh: this.toNullableNumber(current.wind_speed_10m),
      windDirectionDegrees: this.toNullableNumber(current.wind_direction_10m),
      windGustsKmh: this.toNullableNumber(current.wind_gusts_10m),
      uvIndex: matchingHour?.uvIndex ?? null,
      isDay: this.toNullableBoolean(current.is_day)
    };
  }

  private mapHourlyForecast(hourly: OpenMeteoHourly | undefined) {
    const times = hourly?.time ?? [];

    return times.map((time, index) => {
      const weatherCode = this.valueAt(hourly?.weather_code, index);

      return {
        time,
        temperatureC: this.valueAt(hourly?.temperature_2m, index),
        apparentTemperatureC: this.valueAt(hourly?.apparent_temperature, index),
        relativeHumidityPercent: this.valueAt(hourly?.relative_humidity_2m, index),
        precipitationProbabilityPercent: this.valueAt(hourly?.precipitation_probability, index),
        precipitationMm: this.valueAt(hourly?.precipitation, index),
        rainMm: this.valueAt(hourly?.rain, index),
        showersMm: this.valueAt(hourly?.showers, index),
        snowfallCm: this.valueAt(hourly?.snowfall, index),
        weatherCode,
        weatherLabel: this.getWeatherLabel(weatherCode),
        cloudCoverPercent: this.valueAt(hourly?.cloud_cover, index),
        windSpeedKmh: this.valueAt(hourly?.wind_speed_10m, index),
        windDirectionDegrees: this.valueAt(hourly?.wind_direction_10m, index),
        windGustsKmh: this.valueAt(hourly?.wind_gusts_10m, index),
        uvIndex: this.valueAt(hourly?.uv_index, index),
        isDay: this.toNullableBoolean(this.valueAt(hourly?.is_day, index))
      };
    });
  }

  private mapDailyForecast(daily: OpenMeteoDaily | undefined) {
    const dates = daily?.time ?? [];

    return dates.map((date, index) => {
      const weatherCode = this.valueAt(daily?.weather_code, index);

      return {
        date,
        weatherCode,
        weatherLabel: this.getWeatherLabel(weatherCode),
        temperatureMaxC: this.valueAt(daily?.temperature_2m_max, index),
        temperatureMinC: this.valueAt(daily?.temperature_2m_min, index),
        sunrise: daily?.sunrise?.[index] ?? null,
        sunset: daily?.sunset?.[index] ?? null,
        uvIndexMax: this.valueAt(daily?.uv_index_max, index),
        precipitationSumMm: this.valueAt(daily?.precipitation_sum, index),
        precipitationProbabilityMaxPercent: this.valueAt(daily?.precipitation_probability_max, index),
        windSpeedMaxKmh: this.valueAt(daily?.wind_speed_10m_max, index)
      };
    });
  }

  private async fetchJson<T>(url: URL): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });

      const data = (await response.json()) as T | OpenMeteoError;

      if (!response.ok || this.isOpenMeteoError(data)) {
        const reason = this.isOpenMeteoError(data) ? data.reason : `HTTP ${response.status}`;
        throw new BadGatewayException(`Weather provider request failed: ${reason ?? "unknown error"}`);
      }

      return data;
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }

      const reason = error instanceof Error ? error.message : "unknown error";
      throw new BadGatewayException(`Weather provider request failed: ${reason}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  private valueAt(values: NullableNumberArray | undefined, index: number) {
    return this.toNullableNumber(values?.[index]);
  }

  private toNullableNumber(value: number | null | undefined) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }

  private toNullableBoolean(value: number | null | undefined) {
    if (value === 0) {
      return false;
    }

    if (value === 1) {
      return true;
    }

    return null;
  }

  private getWeatherLabel(code: number | null) {
    if (code === null) {
      return "Unbekannt";
    }

    if (code === 0) {
      return "Klar";
    }

    if ([1, 2].includes(code)) {
      return "Leicht bewölkt";
    }

    if (code === 3) {
      return "Bewölkt";
    }

    if ([45, 48].includes(code)) {
      return "Nebel";
    }

    if ([51, 53, 55, 56, 57].includes(code)) {
      return "Nieselregen";
    }

    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
      return "Regen";
    }

    if ([71, 73, 75, 77, 85, 86].includes(code)) {
      return "Schnee";
    }

    if ([95, 96, 99].includes(code)) {
      return "Gewitter";
    }

    return "Wechselhaft";
  }

  private formatDisplayName(location: OpenMeteoGeocodingLocation) {
    const parts = [location.name, location.admin1, location.country].filter(Boolean);
    return Array.from(new Set(parts)).join(", ");
  }

  private isOpenMeteoError(data: unknown): data is OpenMeteoError {
    return typeof data === "object" && data !== null && "error" in data && (data as { error?: unknown }).error === true;
  }
}
