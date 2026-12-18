import { IsBoolean, IsInt, IsOptional, Max, Min } from "class-validator";
import { CheckKind } from "./server.types";

/** Per kind settings stored in `MonitoredService.options`. A missing key means the default of its kind. */
export type CheckOptions = {
  /** http: follow redirects instead of counting a 3xx as a failure. */
  followRedirects?: boolean;
  /** http: warn this many days before the certificate ends, 0 turns the warning off. */
  certWarnDays?: number;
  /** minecraft: keep the player count of the last 24 hours. */
  trackPlayers?: boolean;
  /** systemd and docker: warn when the service restarted more often than this in the last hour. */
  restartWarnPerHour?: number;
};

export const DEFAULT_CERT_WARN_DAYS = 14;
export const DEFAULT_RESTART_WARN_PER_HOUR = 3;

const MAX_CERT_WARN_DAYS = 90;
const MAX_RESTARTS_PER_HOUR = 100;

const KEYS_BY_KIND: Record<CheckKind, (keyof CheckOptions)[]> = {
  docker: ["restartWarnPerHour"],
  http: ["followRedirects", "certWarnDays"],
  minecraft: ["trackPlayers"],
  systemd: ["restartWarnPerHour"],
  tcp: []
};

export class CheckOptionsDto implements CheckOptions {
  @IsOptional() @IsBoolean() followRedirects?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_CERT_WARN_DAYS) certWarnDays?: number;
  @IsOptional() @IsBoolean() trackPlayers?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(MAX_RESTARTS_PER_HOUR) restartWarnPerHour?: number;
}

/** Keeps only the settings the kind reads, so a form that sends everything cannot store nonsense. Null when nothing is left. */
export function pickOptions(kind: CheckKind, options: CheckOptions | null | undefined): CheckOptions | null {
  const picked: CheckOptions = {};

  for (const key of KEYS_BY_KIND[kind]) {
    if (options?.[key] !== undefined) Object.assign(picked, { [key]: options[key] });
  }

  return Object.keys(picked).length ? picked : null;
}

/** The settings of a kind with the defaults filled in, what the app shows in its form. */
export function withDefaults(kind: CheckKind, options: CheckOptions): CheckOptions {
  switch (kind) {
    case "http":
      return { certWarnDays: DEFAULT_CERT_WARN_DAYS, followRedirects: false, ...options };
    case "minecraft":
      return { trackPlayers: true, ...options };
    case "systemd":
    case "docker":
      return { restartWarnPerHour: DEFAULT_RESTART_WARN_PER_HOUR, ...options };
    case "tcp":
      return {};
  }
}

/** The stored JSON as options. */
export function optionsOf(value: unknown): CheckOptions {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
