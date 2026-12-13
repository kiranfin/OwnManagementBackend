const REQUEST_TIMEOUT_MS = 7000;
/** Wikidata asks automated clients for a descriptive user agent. */
const USER_AGENT = "OwnManagement-Watchlist/1.0";

/** GET (or JSON POST) with a timeout, shared by all lookup and sync clients. */
export async function fetchJson<T>(url: URL, headers?: Record<string, string>, init?: { body: string; method: "POST" }): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      body: init?.body,
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        ...(init ? { "Content-Type": "application/json" } : {}),
        ...headers
      },
      method: init?.method ?? "GET",
      signal: controller.signal
    });

    if (!response.ok) throw new Error(`${url.host} HTTP ${response.status}`);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`${url.host} timeout`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

