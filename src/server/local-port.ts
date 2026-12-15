const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "0.0.0.0"];

/** Port of a URL that points to the machine of its agent, null for remote hosts. */
export function localPort(url: string): number | null {
  try {
    const parsed = new URL(url);
    if (!LOCAL_HOSTS.includes(parsed.hostname.replace(/^\[|\]$/g, ""))) return null;
    if (parsed.port) return Number(parsed.port);
    return parsed.protocol === "https:" ? 443 : 80;
  } catch {
    return null;
  }
}
