export type HostPort = { host: string; port: number };

/** `host:port`, `[::1]:25565` or a bare host with the default port. Null when the text is not an address. */
export function parseHostPort(target: string, defaultPort: number | null = null): HostPort | null {
  const trimmed = target.trim();
  const bracketed = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(trimmed);
  const plain = /^([^:\s[\]]+)(?::(\d{1,5}))?$/.exec(trimmed);
  const match = bracketed ?? plain;
  if (!match) return null;

  const port = match[2] ? Number(match[2]) : defaultPort;
  if (port === null || port < 1 || port > 65535) return null;

  return { host: match[1], port };
}
