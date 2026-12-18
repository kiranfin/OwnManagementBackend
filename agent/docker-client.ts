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

type DockerAnswer = { status: number; body: string };

/**
 * Minimal read-only Docker client. `host` is a unix socket path or the http:// address of a socket proxy
 * (recommended, so the agent never gets full Docker rights). Every function returns null when the Docker API is not
 * reachable, which is the normal case: the agent user is not allowed to open the socket and falls back to Docker's files.
 */
export async function listContainers(host: string | undefined, all = false): Promise<DockerContainer[] | null> {
  const answer = await dockerGet(host, `/containers/json${all ? "?all=true" : ""}`);
  return answer?.status === 200 ? parseJson<DockerContainer[]>(answer.body) : null;
}

/** The inspect document of a container (same shape as Docker's own `config.v2.json`), "missing" when Docker says there is none of that name, null when Docker could not be asked. */
export async function inspectContainer(host: string | undefined, name: string): Promise<object | "missing" | null> {
  const answer = await dockerGet(host, `/containers/${encodeURIComponent(name)}/json`);
  if (!answer) return null;
  if (answer.status === 404) return "missing";

  return answer.status === 200 ? parseJson<object>(answer.body) : null;
}

function parseJson<T>(body: string): T | null {
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

async function dockerGet(host: string | undefined, path: string): Promise<DockerAnswer | null> {
  try {
    if (host?.startsWith("http://") || host?.startsWith("https://")) {
      const response = await fetch(`${host.replace(/\/$/, "")}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      return { body: await response.text(), status: response.status };
    }

    const socketPath = host || DEFAULT_SOCKET;
    if (!existsSync(socketPath)) return null;

    return await new Promise<DockerAnswer | null>((resolve) => {
      const req = request({ method: "GET", path, socketPath, timeout: TIMEOUT_MS }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (body += chunk));
        res.on("end", () => resolve({ body, status: res.statusCode ?? 0 }));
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
