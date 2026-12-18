import { AgentAnswer, AgentCommand, AgentReport, EnrollAnswer, EnrollRequest } from "./types";

const REPORT_TIMEOUT_MS = 20 * 1000;
/** The backend holds a poll for up to 25 seconds. */
const POLL_TIMEOUT_MS = 40 * 1000;
const MIN_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 60 * 1000;

/** Delay before retry number `attempt` (1 based): doubles from one second up to a minute. */
export function backoffDelay(attempt: number): number {
  return Math.min(MAX_BACKOFF_MS, MIN_BACKOFF_MS * 2 ** Math.max(0, attempt - 1));
}

export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** The German reason the backend gave (its `message` field), when there was one. */
    readonly detail: string | null = null
  ) {
    super(message);
  }
}

/** One JSON request. The token, when there is one, only ever goes into the Authorization header, never into a message. */
async function requestJson<T>(url: string, method: string, path: string, timeoutMs: number, options: { token?: string; body?: unknown } = {}): Promise<T> {
  const { body, token } = options;
  let response: Response;

  try {
    response = await fetch(`${url}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      method,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    throw new BackendError(`${method} ${path} failed: ${cause ?? (error instanceof Error ? error.name : "error")}`, null);
  }

  if (!response.ok) {
    const hint = response.status === 401 && token ? " (token rejected, run the install command from the app again)" : "";
    throw new BackendError(`${method} ${path} answered ${response.status}${hint}`, response.status, await readDetail(response));
  }

  return (await response.json()) as T;
}

async function readDetail(response: Response): Promise<string | null> {
  try {
    const message = ((await response.json()) as { message?: unknown }).message;
    return typeof message === "string" ? message : null;
  } catch {
    return null;
  }
}

/** Trades a connect code for this machine's token. No token yet, the code is the proof. */
export function enrollWithBackend(url: string, request: EnrollRequest): Promise<EnrollAnswer> {
  return requestJson<EnrollAnswer>(url, "POST", "/api/agent/enroll", REPORT_TIMEOUT_MS, { body: request });
}

/** Talks to the backend. The token only ever goes into the Authorization header, never into a message. */
export class BackendClient {
  constructor(
    private readonly url: string,
    private readonly token: string
  ) {}

  report(report: AgentReport): Promise<AgentAnswer> {
    return this.request<AgentAnswer>("POST", "/api/agent/report", REPORT_TIMEOUT_MS, report);
  }

  /** Long poll: answers when the app wants a test, check or scan, or empty after about 25 seconds. */
  pollCommands(): Promise<AgentCommand[]> {
    return this.request<AgentCommand[]>("GET", "/api/agent/commands", POLL_TIMEOUT_MS);
  }

  private request<T>(method: string, path: string, timeoutMs: number, body?: unknown): Promise<T> {
    return requestJson<T>(this.url, method, path, timeoutMs, { body, token: this.token });
  }
}
