import { isValidTimeZone } from "../common/zoned-time";

const DEFAULT_TIME_ZONE = "Europe/Berlin";
const DEFAULT_DESKTOP_RELEASE_DIR = "data/desktop";
const RELEASE_TOKEN_MIN_LENGTH = 32;

type EnvInput = Record<string, string | undefined>;

export type AppEnv = {
  /** Lets anyone who reaches the server create an account. Off unless `ALLOW_REGISTRATION=true`. */
  ALLOW_REGISTRATION: boolean;
  /** CoC Tracker backend the app is served from, with its key. Both missing means the module is not set up. */
  COC_API_URL?: string;
  COC_APP_KEY?: string;
  /** MyTTR Tracker backend behind the Tischtennis module. Missing means the module is not set up. */
  TT_API_URL?: string;
  DATABASE_URL: string;
  /** Folder of the installers of the Windows app. Default `data/desktop`, a volume in Docker. */
  DESKTOP_RELEASE_DIR: string;
  /** Lets GitHub upload a new installer. Without it uploads are refused. */
  DESKTOP_RELEASE_TOKEN?: string;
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
  /** Hosts a user may connect as their KiranfinStudy server, comma separated. Empty means nobody can. */
  STUDY_ALLOWED_HOSTS: string;
};

/** The address of another backend without a trailing slash, or undefined when it is not set. */
function externalUrl(config: EnvInput, key: "COC_API_URL" | "TT_API_URL"): string | undefined {
  const url = config[key]?.trim().replace(/\/+$/, "") || undefined;

  if (url !== undefined && !/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(url)) {
    throw new Error(`${key} must look like https://example.com or https://example.com/prefix`);
  }

  return url;
}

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

  const releaseToken = config.DESKTOP_RELEASE_TOKEN?.trim() || undefined;

  if (releaseToken !== undefined && releaseToken.length < RELEASE_TOKEN_MIN_LENGTH) {
    throw new Error(`DESKTOP_RELEASE_TOKEN must have at least ${RELEASE_TOKEN_MIN_LENGTH} characters`);
  }

  return {
    ALLOW_REGISTRATION: config.ALLOW_REGISTRATION?.trim().toLowerCase() === "true",
    COC_API_URL: externalUrl(config, "COC_API_URL"),
    COC_APP_KEY: config.COC_APP_KEY?.trim() || undefined,
    TT_API_URL: externalUrl(config, "TT_API_URL"),
    APP_TIME_ZONE: appTimeZone,
    DATABASE_URL: config.DATABASE_URL,
    DESKTOP_RELEASE_DIR: config.DESKTOP_RELEASE_DIR?.trim() || DEFAULT_DESKTOP_RELEASE_DIR,
    DESKTOP_RELEASE_TOKEN: releaseToken,
    JWT_ACCESS_EXPIRES_IN: config.JWT_ACCESS_EXPIRES_IN ?? "15m",
    JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET,
    JWT_REFRESH_EXPIRES_IN: config.JWT_REFRESH_EXPIRES_IN ?? "7d",
    JWT_REFRESH_SECRET: config.JWT_REFRESH_SECRET,
    NODE_ENV: nodeEnv as AppEnv["NODE_ENV"],
    PORT: port,
    PUBLIC_BASE_URL: publicBaseUrl,
    STUDY_ALLOWED_HOSTS: config.STUDY_ALLOWED_HOSTS?.trim() ?? ""
  };
}
