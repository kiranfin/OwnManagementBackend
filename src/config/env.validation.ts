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
  /** Public https address of this backend without `/api`. Invite links point to it so chat apps make them clickable. */
  PUBLIC_BASE_URL?: string;
  /** Time zone for calendar steps of repeating todos and routines (IANA name). Default Europe/Berlin. */
  APP_TIME_ZONE: string;
  /** 32 random bytes, base64. Encrypts the bank logins of the finance module. Needed only once a finance connection is made. */
  FINANCE_ENCRYPTION_KEY?: string;
  /** FinTS product registration (Deutsche Kreditwirtschaft). Needed only to connect a bank. */
  FINTS_PRODUCT_ID?: string;
  FINTS_PRODUCT_VERSION?: string;
  /** Scalable CLI binary (`sc`) and the folder that holds one config and session folder per connection. */
  SC_BINARY: string;
  SC_DATA_DIR: string;
};

const FINANCE_KEY_BYTES = 32;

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

  const publicBaseUrl = config.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") || undefined;

  if (publicBaseUrl !== undefined && !/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(publicBaseUrl)) {
    throw new Error("PUBLIC_BASE_URL must look like https://example.com or https://example.com/prefix, without /api, a query or a fragment");
  }

  const appTimeZone = config.APP_TIME_ZONE?.trim() || DEFAULT_TIME_ZONE;

  if (!isValidTimeZone(appTimeZone)) {
    throw new Error("APP_TIME_ZONE must be an IANA time zone like Europe/Berlin");
  }

  const financeKey = config.FINANCE_ENCRYPTION_KEY?.trim() || undefined;

  if (financeKey !== undefined && Buffer.from(financeKey, "base64").length !== FINANCE_KEY_BYTES) {
    throw new Error("FINANCE_ENCRYPTION_KEY must be 32 random bytes encoded as base64 (openssl rand -base64 32)");
  }

  return {
    APP_TIME_ZONE: appTimeZone,
    DATABASE_URL: config.DATABASE_URL,
    JWT_ACCESS_EXPIRES_IN: config.JWT_ACCESS_EXPIRES_IN ?? "15m",
    JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET,
    JWT_REFRESH_EXPIRES_IN: config.JWT_REFRESH_EXPIRES_IN ?? "7d",
    JWT_REFRESH_SECRET: config.JWT_REFRESH_SECRET,
    FINANCE_ENCRYPTION_KEY: financeKey,
    FINTS_PRODUCT_ID: config.FINTS_PRODUCT_ID?.trim() || undefined,
    FINTS_PRODUCT_VERSION: config.FINTS_PRODUCT_VERSION?.trim() || undefined,
    NODE_ENV: nodeEnv as AppEnv["NODE_ENV"],
    PORT: port,
    PUBLIC_BASE_URL: publicBaseUrl,
    SC_BINARY: config.SC_BINARY?.trim() || "sc",
    SC_DATA_DIR: config.SC_DATA_DIR?.trim() || "/data/scalable"
  };
}
