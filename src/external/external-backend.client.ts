import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common";
import { BodyTooLargeError, readTextLimited } from "../common/read-limited";

/** Shorter than the 15 seconds the app waits, so the app gets an answer instead of running into its own timeout. */
const TIMEOUT_MS = 12_000;
const MAX_BYTES = 5 * 1024 * 1024;

export type ExternalBackend = {
  /** Name shown to the user in messages. */
  label: string;
  url: string | undefined;
  headers?: Record<string, string>;
};

/** The `{ error: { code, message } }` body of the other backends, the app reads the code. */
function failure(status: number, code: string, message: string): HttpException {
  return new HttpException({ error: { code, message } }, status);
}

function parseJson(text: string | null): unknown {
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Reads from the CoC and Tischtennis backends for the app, so their addresses and keys stay on the server. */
@Injectable()
export class ExternalBackendClient {
  private readonly logger = new Logger(ExternalBackendClient.name);

  /** `path` starts with "/" and is built by the controllers from validated parts only. */
  async get(backend: ExternalBackend, path: string): Promise<unknown> {
    if (!backend.url) {
      throw failure(HttpStatus.SERVICE_UNAVAILABLE, "notConfigured", `${backend.label} ist auf dem Server nicht eingerichtet`);
    }

    const { ok, status, body } = await this.read(backend, `${backend.url}${path}`);

    if (ok && body !== null) return body;
    throw this.toFailure(backend.label, status, body);
  }

  private async read(backend: ExternalBackend, url: string) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", ...backend.headers },
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      const body = parseJson(await readTextLimited(response, MAX_BYTES));

      return { body, ok: response.ok, status: response.status };
    } catch (error) {
      const reason = error instanceof BodyTooLargeError ? "answer too large" : error instanceof Error ? error.name : "unknown error";
      this.logger.warn(`${backend.label} not readable: ${reason}`);
      throw failure(HttpStatus.BAD_GATEWAY, "upstream", `${backend.label} ist gerade nicht erreichbar`);
    }
  }

  private toFailure(label: string, status: number, body: unknown): HttpException {
    this.logger.warn(`${label} answered ${status}`);

    // A 401 of our own answer would make the app renew its session, so a refused key is reported as a gateway error.
    if (status === Number(HttpStatus.UNAUTHORIZED)) {
      return failure(HttpStatus.BAD_GATEWAY, "unauthorized", `${label} hat den Zugang abgelehnt`);
    }

    const error = (body as { error?: { code?: string; message?: string } } | null)?.error;
    const passed = status >= 400 ? status : HttpStatus.BAD_GATEWAY;

    return failure(passed, error?.code ?? "upstream", error?.message ?? `${label} antwortet nicht wie erwartet`);
  }
}
