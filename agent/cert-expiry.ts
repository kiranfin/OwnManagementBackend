import { connect } from "node:tls";

const CERT_TIMEOUT_MS = 3000;
/** A certificate does not change by the minute, so one read per host and hour is plenty. */
const CACHE_MS = 60 * 60 * 1000;

export type CertReader = (host: string, port: number) => Promise<string | null>;

const cache = new Map<string, { expiresAt: string | null; readAt: number }>();

/**
 * When the TLS certificate of a host ends, as an ISO time, null when it can not be read. The chain is not checked
 * on purpose: an expired or untrusted certificate is exactly what the warning is about. Never throws.
 */
export const readCertExpiry: CertReader = async (host, port) => {
  const key = `${host}:${port}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.readAt < CACHE_MS) return cached.expiresAt;

  const expiresAt = await fetchCertExpiry(host, port);
  cache.set(key, { expiresAt, readAt: Date.now() });
  return expiresAt;
};

function fetchCertExpiry(host: string, port: number): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = connect({ host, port, rejectUnauthorized: false, servername: host }, () => {
      const validTo = socket.getPeerCertificate().valid_to;
      const time = validTo ? new Date(validTo).getTime() : NaN;
      socket.destroy();
      resolve(Number.isNaN(time) ? null : new Date(time).toISOString());
    });

    socket.setTimeout(CERT_TIMEOUT_MS, () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(null);
    });
  });
}
