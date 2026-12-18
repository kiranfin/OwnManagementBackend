import { nameFromHealthBody } from "./service-name";

export const PROBE_TIMEOUT_MS = 1500;
/** Enough for a JSON health answer or the head of an HTML page, where the title is. */
const MAX_BODY_BYTES = 4096;
/** Tried in this order, the first 2xx wins. */
const HEALTH_PATHS = ["/api/health", "/health", "/healthz", "/status", "/"];

export type Probe = { isHttp: boolean; healthPath: string | null; statusCode: number | null; bodyName: string | null };

export async function probePort(port: number): Promise<Probe> {
  let isHttp = false;
  let firstStatus: number | null = null;

  for (const path of HEALTH_PATHS) {
    const result = await probePath(port, path);

    if (result.statusCode === null) {
      // Not HTTP at all (or nothing answering), no point in trying more paths.
      if (!isHttp) return { bodyName: null, healthPath: null, isHttp: false, statusCode: null };
      continue;
    }

    isHttp = true;
    firstStatus ??= result.statusCode;
    if (result.healthPath) return result;
  }

  return { bodyName: null, healthPath: null, isHttp, statusCode: firstStatus };
}

export async function probePath(port: number, path: string): Promise<Probe> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    });
    const ok = response.status >= 200 && response.status < 300;
    const bodyName = ok ? nameFromHealthBody(await readBodyStart(response)) : null;
    if (!ok) await response.body?.cancel();

    return { bodyName, healthPath: ok ? path : null, isHttp: true, statusCode: response.status };
  } catch {
    return { bodyName: null, healthPath: null, isHttp: false, statusCode: null };
  }
}

/** Reads the first bytes of an answer and drops the rest, a health answer can be a large page. Leaving the loop cancels the stream. */
async function readBodyStart(response: Response): Promise<string> {
  const body = response.body as unknown as AsyncIterable<Uint8Array> | null;
  const chunks: Uint8Array[] = [];
  let size = 0;

  for await (const chunk of body ?? []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= MAX_BODY_BYTES) break;
  }

  return Buffer.concat(chunks).subarray(0, MAX_BODY_BYTES).toString("utf8");
}
