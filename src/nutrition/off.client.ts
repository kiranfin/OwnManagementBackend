import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { OffProduct, ParsedFood, parseOffProduct } from "./off.parser";

/** The classic cgi search needs an account now, so search runs on the Open Food Facts search service. */
const SEARCH_URL = "https://search.openfoodfacts.org/search";
const PRODUCT_URL = "https://world.openfoodfacts.org/api/v2/product/";
const FIELDS = "code,product_name,product_name_de,brands,quantity,serving_quantity,nutriments";
const PAGE_SIZE = 20;
const REQUEST_TIMEOUT_MS = 9000;
/** Open Food Facts requires an identifying User-Agent. Never put personal data in it. */
const USER_AGENT = "OwnManagement/0.5 (private app)";
const SEARCH_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_CACHE_MAX = 300;
const PRODUCT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PRODUCT_CACHE_MAX = 500;
/** Open Food Facts allows 10 searches and 100 product reads per minute, we stay below that. */
const SEARCH_LIMIT_PER_MINUTE = 8;
const PRODUCT_LIMIT_PER_MINUTE = 90;
const MINUTE_MS = 60 * 1000;

export type OffSearchResult = { foods: ParsedFood[]; hasMore: boolean };

type CacheEntry<T> = { expiresAt: number; value: Promise<T> };

/** Open Food Facts access with an in-memory cache and a request budget, so a busy day never gets us blocked. */
@Injectable()
export class OffClient {
  private readonly logger = new Logger(OffClient.name);
  private readonly searchCache = new Map<string, CacheEntry<OffSearchResult>>();
  private readonly productCache = new Map<string, CacheEntry<ParsedFood | null>>();
  private readonly searchLog: number[] = [];
  private readonly productLog: number[] = [];

  search(query: string, page: number) {
    const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
    const url = `${SEARCH_URL}?${new URLSearchParams({ fields: FIELDS, langs: "de", page: String(page), page_size: String(PAGE_SIZE), q: normalized }).toString()}`;

    return this.cached(this.searchCache, `${normalized}:${page}`, SEARCH_TTL_MS, SEARCH_CACHE_MAX, async () => {
      this.takeBudget(this.searchLog, SEARCH_LIMIT_PER_MINUTE);
      const body = await this.fetchJson<{ hits?: OffProduct[]; page_count?: number }>(url);
      const foods = (body?.hits ?? []).flatMap((hit) => parseOffProduct(hit) ?? []);

      return { foods, hasMore: page < (body?.page_count ?? 0) };
    });
  }

  /** The product for a barcode, or null when Open Food Facts does not know it (or it has no calories). */
  getProduct(code: string) {
    const url = `${PRODUCT_URL}${encodeURIComponent(code)}?fields=${FIELDS}`;

    return this.cached(this.productCache, code, PRODUCT_TTL_MS, PRODUCT_CACHE_MAX, async () => {
      this.takeBudget(this.productLog, PRODUCT_LIMIT_PER_MINUTE);
      const body = await this.fetchJson<{ product?: OffProduct; status?: number }>(url);

      return body?.product && body.status !== 0 ? parseOffProduct({ ...body.product, code }) : null;
    });
  }

  private cached<T>(cache: Map<string, CacheEntry<T>>, key: string, ttl: number, max: number, load: () => Promise<T>) {
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now) return hit.value;

    for (const [entryKey, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(entryKey);
    }
    // Maps iterate in insertion order, so the first key is the oldest one.
    while (cache.size >= max) cache.delete(cache.keys().next().value as string);

    const value = load().catch((error: unknown) => {
      // Do not keep failures around, the next request should try again.
      cache.delete(key);
      throw error;
    });
    cache.set(key, { expiresAt: now + ttl, value });
    return value;
  }

  private takeBudget(log: number[], limit: number) {
    const now = Date.now();
    while (log.length && log[0] <= now - MINUTE_MS) log.shift();

    if (log.length >= limit) {
      throw new ServiceUnavailableException("Zu viele Suchen gerade, bitte kurz warten");
    }
    log.push(now);
  }

  /** Returns null for HTTP 404 (unknown barcode). Every other failure is a bad gateway. */
  private async fetchJson<T>(url: string): Promise<T | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: controller.signal });

      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      return (await response.json()) as T;
    } catch (error) {
      this.logger.warn(`Open Food Facts request failed: ${error instanceof Error ? error.message : "unknown error"}`);
      throw new BadGatewayException("Lebensmittel konnten nicht geladen werden");
    } finally {
      clearTimeout(timeout);
    }
  }
}
