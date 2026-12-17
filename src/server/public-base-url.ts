/** The two things of an Express request that matter here, so a test does not need a real one. */
export type RequestOrigin = { protocol: string; get(name: string): string | undefined };

/**
 * The address agents report to: `PUBLIC_BASE_URL`, else the address this very request came in on (the reverse proxy
 * has to pass `X-Forwarded-Proto` and `Host`, `trust proxy` is set in `main.ts`), so a reachable backend always has a command.
 */
export function publicBaseUrl(configured: string | undefined, request: RequestOrigin): string {
  return configured ?? `${request.protocol}://${request.get("host") ?? "localhost"}`;
}
