import { Injectable, Logger } from "@nestjs/common";
import { BodyTooLargeError, readTextLimited } from "../common/read-limited";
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

  private async readLimited(response: Response, host: string): Promise<string> {
    let text: string | null;

    try {
      text = await readTextLimited(response, FEED_MAX_BYTES);
    } catch (error) {
      if (!(error instanceof BodyTooLargeError)) throw error;
      this.logger.warn(`Feed of ${host} is larger than ${FEED_MAX_BYTES} bytes`);
      throw new UniFeedError("Der Kalender ist zu groß");
    }

    if (text === null) throw new UniFeedError("Der Kalender ist leer");
    return text;
  }
}
