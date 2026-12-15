import { AgentAnswer, AgentCommand, AgentReport } from "./types";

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
    readonly status: number | null
  ) {
    super(message);
  }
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

  private async request<T>(method: string, path: string, timeoutMs: number, body?: unknown): Promise<T> {
    let response: Response;

    try {
      response = await fetch(`${this.url}${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { Authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        method,
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      const cause = (error as { cause?: { code?: string } }).cause?.code;
      throw new BackendError(`${method} ${path} failed: ${cause ?? (error instanceof Error ? error.name : "error")}`, null);
    }

    if (!response.ok) {
      const hint = response.status === 401 ? " (token rejected, run the install command from the app again)" : "";
      throw new BackendError(`${method} ${path} answered ${response.status}${hint}`, response.status);
    }

    return (await response.json()) as T;
  }
}
