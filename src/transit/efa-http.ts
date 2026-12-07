import { BadGatewayException } from "@nestjs/common";

export const EFA_BASE_URL = "https://www3.vvs.de/mngvvs";
const REQUEST_TIMEOUT_MS = 9000;

export type EfaSystemMessage = {
  code?: number;
  module?: string;
  text?: string;
  type?: string;
};

/** GET against the VVS EFA API with a timeout. Every failure becomes a 502 so the app shows one error shape. */
export async function fetchEfaJson<T>(url: URL): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    const data = (await response.json()) as T;

    if (!response.ok) {
      throw new BadGatewayException(`VVS request failed with HTTP ${response.status}`);
    }

    return data;
  } catch (error) {
    if (error instanceof BadGatewayException) {
      throw error;
    }

    const reason = error instanceof Error ? error.message : "unknown error";
    throw new BadGatewayException(`VVS request failed: ${reason}`);
  } finally {
    clearTimeout(timeout);
  }
}

/** EFA sends numbers as numbers or strings, anything unusable becomes null. */
export function toNullableNumber(value: number | string | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string" && value.trim().length) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}
