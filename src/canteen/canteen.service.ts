import { BadGatewayException, BadRequestException, Injectable } from "@nestjs/common";
import { MAXMANAGER_BASE_URL, parseMenuHtml } from "./canteen.parser";
import { CanteenDay, CanteenLocation } from "./canteen.types";

const MENU_URL = new URL("inc/ajax-php_konnektor.inc.php", MAXMANAGER_BASE_URL).toString();
const REQUEST_TIMEOUT_MS = 9000;
const CACHE_TTL_MS = 30 * 60 * 1000;
/** How far /upcoming looks ahead. maxmanager only publishes this week and next week. */
const UPCOMING_MAX_DAYS = 10;

/** Locations from the dropdown on the Speiseplan page (value = locId). */
export const CANTEEN_LOCATIONS: CanteenLocation[] = [
  { id: 2, name: "Mensa Vaihingen" },
  { id: 16, name: "Mensa Central" },
  { id: 4, name: "Mensa HMDK" },
  { id: 7, name: "Mensa ABK" },
  { id: 1, name: "Mensa Ludwigsburg" },
  { id: 6, name: "Mensa Esslingen Flandernstraße" },
  { id: 9, name: "Mensa Esslingen Stadtmitte" },
  { id: 12, name: "Mensa Horb" },
  { id: 13, name: "Essensausgabe Göppingen" }
];

type CacheEntry = {
  expiresAt: number;
  value: Promise<CanteenDay>;
};

/** Plain date math on "YYYY-MM-DD" strings in UTC, so the server time zone never shifts a day. */
function parseDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));

  if (Number.isNaN(value.getTime()) || value.toISOString().slice(0, 10) !== date) {
    throw new BadRequestException("Ungültiges Datum");
  }

  return value;
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function mondayOf(date: Date) {
  const weekday = (date.getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
}

@Injectable()
export class CanteenService {
  private readonly cache = new Map<string, CacheEntry>();

  getLocations() {
    return CANTEEN_LOCATIONS;
  }

  getMenu(locationId: number, date: string) {
    const location = this.findLocation(locationId);
    const day = parseDate(date);
    const key = `${location.id}:${date}`;
    const now = Date.now();
    const cached = this.cache.get(key);

    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    this.pruneCache(now);

    const value = this.fetchMenu(location, day).catch((error: unknown) => {
      // Do not keep failures around, the next request should try again.
      this.cache.delete(key);
      throw error;
    });

    this.cache.set(key, { expiresAt: now + CACHE_TTL_MS, value });
    return value;
  }

  /** First day from `from` on (inclusive) that has a menu, or null when nothing is published. */
  async getUpcoming(locationId: number, from: string) {
    const start = parseDate(from);

    for (let offset = 0; offset < UPCOMING_MAX_DAYS; offset++) {
      const date = addDays(start, offset);
      const weekday = date.getUTCDay();

      // Every location is closed on Sundays, skipping saves a request.
      if (weekday === 0) continue;

      const menu = await this.getMenu(locationId, formatDate(date));
      if (!menu.closed) return { day: menu };
    }

    return { day: null };
  }

  private findLocation(locationId: number) {
    const location = CANTEEN_LOCATIONS.find((item) => item.id === locationId);

    if (!location) {
      throw new BadRequestException("Unbekannte Mensa");
    }

    return location;
  }

  private async fetchMenu(location: CanteenLocation, day: Date): Promise<CanteenDay> {
    const monday = mondayOf(day);
    // maxmanager answers with HTTP 500 when the two week parameters are missing, and also when the
    // parameters are not in this order (func first, as the website sends them). Do not sort them.
    const body = new URLSearchParams([
      ["func", "make_spl"],
      ["locId", String(location.id)],
      ["date", formatDate(day)],
      ["lang", "de"],
      ["startThisWeek", formatDate(monday)],
      ["startNextWeek", formatDate(addDays(monday, 7))]
    ]);

    const html = await this.fetchText(body);
    const parsed = parseMenuHtml(html);

    return {
      categories: parsed.categories,
      closed: parsed.closed,
      date: formatDate(day),
      fetchedAt: new Date().toISOString(),
      locationId: location.id,
      locationName: location.name
    };
  }

  private async fetchText(body: URLSearchParams) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(MENU_URL, {
        body,
        headers: { Accept: "text/html", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
        method: "POST",
        signal: controller.signal
      });

      if (!response.ok) {
        throw new BadGatewayException(`Speiseplan konnte nicht geladen werden: HTTP ${response.status}`);
      }

      return await response.text();
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }

      const reason = error instanceof Error ? error.message : "unknown error";
      throw new BadGatewayException(`Speiseplan konnte nicht geladen werden: ${reason}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  private pruneCache(now: number) {
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= now) this.cache.delete(key);
    }
  }
}
