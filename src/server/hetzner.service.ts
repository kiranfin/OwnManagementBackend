import { BadGatewayException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MetricRange, MetricSeries, MetricType, ServerInfo, ServerMetrics } from "./server.types";

const API_URL = "https://api.hetzner.cloud/v1";
const REQUEST_TIMEOUT_MS = 8000;
const SERVER_TTL_MS = 60 * 1000;

/** Window, resolution and cache time per range. Hetzner allows 3600 requests per hour and project. */
const RANGES: Record<MetricRange, { seconds: number; step: number; ttl: number }> = {
  "1h": { seconds: 60 * 60, step: 60, ttl: 60 * 1000 },
  "24h": { seconds: 24 * 60 * 60, step: 15 * 60, ttl: 5 * 60 * 1000 },
  "7d": { seconds: 7 * 24 * 60 * 60, step: 2 * 60 * 60, ttl: 30 * 60 * 1000 }
};

/** Which Hetzner time series feed which of our series. */
const SERIES: Record<MetricType, { key: MetricSeries["key"]; source: string }[]> = {
  cpu: [{ key: "cpu", source: "cpu" }],
  disk: [
    { key: "read", source: "disk.0.bandwidth.read" },
    { key: "write", source: "disk.0.bandwidth.write" }
  ],
  network: [
    { key: "in", source: "network.0.bandwidth.in" },
    { key: "out", source: "network.0.bandwidth.out" }
  ]
};

type HetznerLocation = { city: string; name: string; country: string };

type HetznerServer = {
  id: number;
  name: string;
  status: string;
  created: string;
  server_type: { name: string; cores: number; memory: number; disk: number };
  /** Current field. Hetzner deprecated `datacenter` and no longer sends it. */
  location?: HetznerLocation;
  /** Old field, only read as a fallback. */
  datacenter?: { location?: HetznerLocation };
  public_net: { ipv4: { ip: string } | null; ipv6: { ip: string } | null };
  image: { description: string } | null;
  included_traffic: number | null;
  ingoing_traffic: number | null;
  outgoing_traffic: number | null;
};

type HetznerMetricsResponse = {
  metrics: { step: number; time_series: Record<string, { values: [number, string][] } | undefined> };
};

type CacheEntry<T> = { expiresAt: number; value: Promise<T> };

@Injectable()
export class HetznerService {
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(private readonly config: ConfigService) {}

  isConfigured() {
    return Boolean(this.config.get<string>("HETZNER_API_TOKEN"));
  }

  getServer(): Promise<ServerInfo> {
    return this.cached("server", SERVER_TTL_MS, async () => {
      const server = await this.fetchServer();

      try {
        return this.toServerInfo(server);
      } catch (error) {
        throw new BadGatewayException(`Unerwartete Antwort von Hetzner: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  }

  getMetrics(type: MetricType, range: MetricRange): Promise<ServerMetrics> {
    const window = RANGES[range];

    return this.cached(`metrics:${type}:${range}`, window.ttl, async () => {
      const server = await this.getServer();
      const end = new Date();
      const start = new Date(end.getTime() - window.seconds * 1000);
      const query = new URLSearchParams({
        end: end.toISOString(),
        start: start.toISOString(),
        step: String(window.step),
        type
      });
      const response = await this.request<HetznerMetricsResponse>(`/servers/${server.id}/metrics?${query.toString()}`);
      const timeSeries = response.metrics.time_series;

      return {
        range,
        series: SERIES[type].map(({ key, source }) => ({
          key,
          points: (timeSeries[source]?.values ?? [])
            .map(([timestamp, value]): [number, number] => [Math.round(timestamp * 1000), Number(value)])
            .filter(([, value]) => Number.isFinite(value))
        })),
        stepSeconds: response.metrics.step ?? window.step,
        type,
        unit: type === "cpu" ? "percent" : "bytesPerSecond"
      };
    });
  }

  private async fetchServer(): Promise<HetznerServer> {
    const serverId = this.config.get<number>("HETZNER_SERVER_ID");

    if (serverId) {
      return (await this.request<{ server: HetznerServer }>(`/servers/${serverId}`)).server;
    }

    const { servers } = await this.request<{ servers: HetznerServer[] }>("/servers?per_page=1");

    if (!servers.length) {
      throw new BadGatewayException("Im Hetzner-Projekt gibt es keinen Server");
    }

    return servers[0];
  }

  private toServerInfo(server: HetznerServer): ServerInfo {
    const location = server.location ?? server.datacenter?.location;

    return {
      created: server.created,
      id: server.id,
      image: server.image?.description ?? null,
      ipv4: server.public_net?.ipv4?.ip ?? null,
      ipv6: server.public_net?.ipv6?.ip ?? null,
      location: {
        city: location?.city ?? "Unbekannt",
        code: location?.name ?? "",
        country: location?.country ?? ""
      },
      name: server.name,
      status: server.status,
      traffic: {
        includedBytes: server.included_traffic,
        ingoingBytes: server.ingoing_traffic,
        outgoingBytes: server.outgoing_traffic
      },
      type: {
        cores: server.server_type.cores,
        diskGb: server.server_type.disk,
        memoryGb: server.server_type.memory,
        name: server.server_type.name.toUpperCase()
      }
    };
  }

  private async request<T>(path: string): Promise<T> {
    const token = this.config.get<string>("HETZNER_API_TOKEN");

    if (!token) {
      throw new ServiceUnavailableException("HETZNER_API_TOKEN ist nicht gesetzt");
    }

    let response: Response;

    try {
      response = await fetch(`${API_URL}${path}`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch (error) {
      throw new BadGatewayException(`Hetzner API nicht erreichbar: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (!response.ok) {
      let message = `Hetzner API antwortet mit ${response.status}`;

      try {
        const body = (await response.json()) as { error?: { message?: string } };
        if (body.error?.message) message = `${message}: ${body.error.message}`;
      } catch {
        // Keep the status only.
      }

      throw new BadGatewayException(message);
    }

    return (await response.json()) as T;
  }

  private cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = this.cache.get(key) as CacheEntry<T> | undefined;

    if (hit && hit.expiresAt > now) {
      return hit.value;
    }

    const value = load().catch((error: unknown) => {
      // Failures are not cached, the next request tries again.
      this.cache.delete(key);
      throw error;
    });

    this.cache.set(key, { expiresAt: now + ttl, value });
    return value;
  }
}
