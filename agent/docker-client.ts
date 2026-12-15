import { existsSync } from "node:fs";
import { request } from "node:http";

const DEFAULT_SOCKET = "/var/run/docker.sock";
const TIMEOUT_MS = 3000;

export type DockerContainer = {
  Id: string;
  Names: string[];
  Image: string;
  State: string;
  Labels: Record<string, string> | null;
  Ports: { IP?: string; PrivatePort: number; PublicPort?: number; Type: string }[];
};

/**
 * Minimal read-only Docker client for discovery. `host` is a unix socket path or the http:// address of a
 * socket proxy (recommended, so the backend never gets full Docker rights). Returns null when Docker is not there,
 * which is the normal case today: the backends run without Docker.
 */
export async function listContainers(host: string | undefined): Promise<DockerContainer[] | null> {
  try {
    if (host?.startsWith("http://") || host?.startsWith("https://")) {
      const response = await fetch(`${host.replace(/\/$/, "")}/containers/json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      return response.ok ? ((await response.json()) as DockerContainer[]) : null;
    }

    const socketPath = host || DEFAULT_SOCKET;
    if (!existsSync(socketPath)) return null;

    return await new Promise<DockerContainer[] | null>((resolve) => {
      const req = request({ method: "GET", path: "/containers/json", socketPath, timeout: TIMEOUT_MS }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (body += chunk));
        res.on("end", () => {
          try {
            resolve(res.statusCode === 200 ? (JSON.parse(body) as DockerContainer[]) : null);
          } catch {
            resolve(null);
          }
        });
      });
      req.on("error", () => resolve(null));
      req.on("timeout", () => {
        req.destroy();
        resolve(null);
      });
      req.end();
    });
  } catch {
    return null;
  }
}
