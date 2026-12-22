import { BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export type AddressRules = { allowedHosts: string[]; production: boolean };

const NOT_AN_ADDRESS = "Das ist keine KiranfinStudy Adresse, sie sieht so aus: https://beispiel.de/study";

/** The hosts of `STUDY_ALLOWED_HOSTS` (comma separated, a port is part of the host). */
export function parseAllowedHosts(raw: string): string[] {
  return raw
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Checks the address a user typed and returns it without a trailing slash. Every account can use the module, so only
 * the listed hosts are ever called and the server cannot be made to reach anything else.
 */
export function studyAddress(input: string, { allowedHosts, production }: AddressRules): string {
  if (allowedHosts.length === 0) {
    throw new BadRequestException("Dieser Server erlaubt noch keine KiranfinStudy Adresse (STUDY_ALLOWED_HOSTS ist leer)");
  }

  let url: URL;

  try {
    url = new URL(input.trim());
  } catch {
    throw new BadRequestException(NOT_AN_ADDRESS);
  }

  const secure = url.protocol === "https:" || (url.protocol === "http:" && !production);
  if (!secure || url.username || url.password || /[?#]/.test(input)) throw new BadRequestException(NOT_AN_ADDRESS);

  if (!allowedHosts.includes(url.host)) {
    throw new BadRequestException(`Die Adresse ${url.host} ist auf diesem Server nicht freigegeben`);
  }

  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

export function addressRules(config: ConfigService): AddressRules {
  return {
    allowedHosts: parseAllowedHosts(config.get<string>("STUDY_ALLOWED_HOSTS") ?? ""),
    production: config.get<string>("NODE_ENV") === "production"
  };
}
