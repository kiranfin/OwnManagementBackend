import { Injectable, Logger } from "@nestjs/common";
import { FEED_MAX_BYTES, FEED_TIMEOUT_MS } from "./uni.constants";

/** A feed could not be read. The message is German and safe to show, it never contains the URL (the URL holds the token). */
export class UniFeedError extends Error {}

const USER_AGENT = "OwnManagement";

/** Downloads a personal iCal feed. Only host names are logged, because the rest of the URL is a credential. */
@Injectable()
export class UniFeedClient {
  private readonly logger = new Logger(UniFeedClient.name);

  /** Returns the feed text. Redirects are refused, so the token can never be sent to another host. */
  async fetch(url: string): Promise<string> {
    const host = new URL(url).host;
    let response: Response;

    try {
      response = await fetch(url, {
        headers: { Accept: "text/calendar", "User-Agent": USER_AGENT },
        redirect: "error",
        signal: AbortSignal.timeout(FEED_TIMEOUT_MS)
      });
    } catch (error) {
      this.logger.warn(`Feed of ${host} not reachable: ${error instanceof Error ? error.name : "unknown error"}`);
      throw new UniFeedError("Der Kalender ist nicht erreichbar");
    }

    if (!response.ok) {
      this.logger.warn(`Feed of ${host} answered ${response.status}`);
      throw new UniFeedError(`Der Kalender antwortet mit Fehler ${response.status}`);
    }

    return this.readLimited(response, host);
  }

  /** Reads the body as a stream and stops as soon as it is larger than the limit. */
  private async readLimited(response: Response, host: string): Promise<string> {
    const reader = response.body?.getReader() as ReadableStreamDefaultReader<Uint8Array> | undefined;
    if (!reader) throw new UniFeedError("Der Kalender ist leer");

    const chunks: Uint8Array[] = [];
    let size = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      size += value.byteLength;

      if (size > FEED_MAX_BYTES) {
        await reader.cancel();
        this.logger.warn(`Feed of ${host} is larger than ${FEED_MAX_BYTES} bytes`);
        throw new UniFeedError("Der Kalender ist zu groß");
      }

      chunks.push(value);
    }

    return Buffer.concat(chunks).toString("utf8");
  }
}
