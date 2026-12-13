import { isValidTimeZone } from "../common/zoned-time";

const DEFAULT_TIME_ZONE = "Europe/Berlin";

type EnvInput = Record<string, string | undefined>;

export type AppEnv = {
  DATABASE_URL: string;
  JWT_ACCESS_EXPIRES_IN: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_EXPIRES_IN: string;
  JWT_REFRESH_SECRET: string;
  NODE_ENV: "development" | "test" | "production";
  PORT: number;
  /** Server module: lower case emails that may open it. Empty means nobody, the module stays hidden. */
  OWNER_EMAILS: string[];
  /** Server module: read-only Hetzner Cloud token. Without it only the backend checks work. */
  HETZNER_API_TOKEN?: string;
  /** Server module: Hetzner server id. Optional, without it the first server of the project is used. */
  HETZNER_SERVER_ID?: number;
  /** Server module: Docker socket for discovery (unix socket path or http://host:port of a socket proxy). */
  DOCKER_HOST?: string;
  /** Public https address of this backend without `/api`. Invite links point to it so chat apps make them clickable. */
  PUBLIC_BASE_URL?: string;
  /** Time zone for calendar steps of repeating todos and routines (IANA name). Default Europe/Berlin. */
  APP_TIME_ZONE: string;
};

export function validateEnv(config: EnvInput): AppEnv {
  const nodeEnv = config.NODE_ENV ?? "development";
  const port = Number(config.PORT ?? 3000);

  if (!["development", "test", "production"].includes(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }

  if (!config.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }

  if (!config.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is required");
  }

  if (!config.JWT_REFRESH_SECRET) {
    throw new Error("JWT_REFRESH_SECRET is required");
  }

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive integer");
  }

  const hetznerServerId = config.HETZNER_SERVER_ID ? Number(config.HETZNER_SERVER_ID) : undefined;

  if (hetznerServerId !== undefined && (!Number.isInteger(hetznerServerId) || hetznerServerId <= 0)) {
    throw new Error("HETZNER_SERVER_ID must be a positive integer");
  }

  const publicBaseUrl = config.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") || undefined;

  if (publicBaseUrl !== undefined && !/^https?:\/\/[^\s/]+$/i.test(publicBaseUrl)) {
    throw new Error("PUBLIC_BASE_URL must look like https://example.com, without a path");
  }

  const appTimeZone = config.APP_TIME_ZONE?.trim() || DEFAULT_TIME_ZONE;

  if (!isValidTimeZone(appTimeZone)) {
    throw new Error("APP_TIME_ZONE must be an IANA time zone like Europe/Berlin");
  }

  return {
    APP_TIME_ZONE: appTimeZone,
    DOCKER_HOST: config.DOCKER_HOST || undefined,
    HETZNER_API_TOKEN: config.HETZNER_API_TOKEN || undefined,
    HETZNER_SERVER_ID: hetznerServerId,
    OWNER_EMAILS: (config.OWNER_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    DATABASE_URL: config.DATABASE_URL,
    JWT_ACCESS_EXPIRES_IN: config.JWT_ACCESS_EXPIRES_IN ?? "15m",
    JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET,
    JWT_REFRESH_EXPIRES_IN: config.JWT_REFRESH_EXPIRES_IN ?? "7d",
    JWT_REFRESH_SECRET: config.JWT_REFRESH_SECRET,
    NODE_ENV: nodeEnv as AppEnv["NODE_ENV"],
    PORT: port,
    PUBLIC_BASE_URL: publicBaseUrl
  };
}
