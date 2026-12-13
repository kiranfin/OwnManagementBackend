import { BadRequestException } from "@nestjs/common";
import { UniFeedSource } from "@prisma/client";
import { UNI_FEED_HOSTS } from "./uni.constants";

const ILIAS_CALENDAR_PATH = /\/calendar\.php$/;
const MAX_URL_LENGTH = 2000;
const URL_HINT_LENGTH = 4;

const NOT_A_FEED: Record<UniFeedSource, string> = {
  CAMPUS: "Das ist kein C@MPUS Kalender Link",
  ILIAS: "Das ist kein ILIAS Kalender Link"
};

/**
 * Checks a pasted feed URL and returns it normalized. Only https links to the host of that source are accepted, so
 * the server never sends the token (or any request) anywhere else. ILIAS links must be the `calendar.php` link with a token.
 */
export function validateFeedUrl(source: UniFeedSource, input: string): string {
  const fail = () => new BadRequestException(NOT_A_FEED[source]);
  let url: URL;

  try {
    url = new URL(input.trim());
  } catch {
    throw fail();
  }

  if (input.length > MAX_URL_LENGTH || url.protocol !== "https:" || url.host !== UNI_FEED_HOSTS[source] || url.username || url.password) {
    throw fail();
  }

  if (source === "ILIAS" && (!ILIAS_CALENDAR_PATH.test(url.pathname) || !url.searchParams.get("token"))) throw fail();

  return url.toString();
}

/** The last characters of the URL (the end of the token), enough to tell two links apart without revealing one. */
export function urlHint(url: string): string {
  return `…${url.slice(-URL_HINT_LENGTH)}`;
}
