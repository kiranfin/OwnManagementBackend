import { BackendClient, backoffDelay } from "./client";
import { runCheck, runChecks } from "./checks";
import { scanServices } from "./discovery";
import { readHostInfo, StatsReader } from "./stats";
import { AGENT_VERSION } from "./version";
import { AgentCommand, AgentReport, AgentService, CheckReport, CommandResult, DiscoveredService, HostInfo } from "./types";

const REPORT_EVERY_MS = 15 * 1000;
const NO_SERVICES_RETRY_MS = 5 * 1000;
/** The backend accepts this many checks per report. */
const MAX_CHECKS_PER_REPORT = 100;
/** Results queue up while the backend is away. The oldest are dropped so a long outage cannot fill the memory. */
const MAX_QUEUED_CHECKS = 500;

type Dependencies = {
  client: Pick<BackendClient, "pollCommands" | "report">;
  dockerHost: string | undefined;
  log: (message: string) => void;
  stats: Pick<StatsReader, "read">;
  readInfo: () => Promise<HostInfo>;
  scan: (dockerHost: string | undefined) => Promise<DiscoveredService[]>;
  check: (services: AgentService[], dockerHost: string | undefined) => Promise<CheckReport[]>;
};

/**
 * The agent: reports the machine's values every 15 seconds, runs the backend's health checks on its own
 * schedule, and answers the app's test, check and scan requests that arrive through the long poll.
 */
export class Agent {
  private services: AgentService[] = [];
  private checkEveryMs = 60 * 1000;
  private discoverEveryMs = 120 * 1000;
  private latestVersion: string | null = null;
  private queuedChecks: CheckReport[] = [];
  private results: CommandResult[] = [];
  private discovered: DiscoveredService[] | null = null;
  private wakeReport: (() => void) | null = null;
  private lastError: string | null = null;
  private connected = false;
  private readonly deps: Dependencies;

  constructor(deps: Pick<Dependencies, "client" | "dockerHost" | "log">, overrides: Partial<Dependencies> = {}) {
    this.deps = { check: runChecks, readInfo: readHostInfo, scan: scanServices, stats: new StatsReader(), ...deps, ...overrides };
  }

  /** Runs until the process ends. */
  async start() {
    await Promise.all([this.reportLoop(), this.commandLoop(), this.checkLoop(), this.discoverLoop()]);
  }

  /** One report. The queued items are put back when the backend does not take them, so nothing is lost. */
  async reportOnce(): Promise<boolean> {
    const checks = this.queuedChecks.splice(0, MAX_CHECKS_PER_REPORT);
    const results = this.results.splice(0);
    const discovered = this.discovered;
    this.discovered = null;

    const report: AgentReport = {
      checks,
      discovered: discovered ?? undefined,
      info: await this.deps.readInfo(),
      results: results.length ? results : undefined,
      stats: await this.deps.stats.read(),
      version: AGENT_VERSION
    };

    try {
      const answer = await this.deps.client.report(report);

      this.services = answer.services;
      this.checkEveryMs = answer.checkEverySeconds * 1000;
      this.discoverEveryMs = answer.discoverEverySeconds * 1000;
      this.latestVersion = answer.latestVersion;
      this.markConnected();
      return true;
    } catch (error) {
      this.queuedChecks = [...checks, ...this.queuedChecks].slice(-MAX_QUEUED_CHECKS);
      this.results = [...results, ...this.results];
      this.discovered ??= discovered;
      this.markFailed(error);
      return false;
    }
  }

  /** Runs what the app asked for and sends the answer with the next report, right away. */
  async handleCommand(command: AgentCommand) {
    if (command.type === "discover") {
      this.discovered = await this.deps.scan(this.deps.dockerHost);
      this.results.push({ commandId: command.id, result: null });
    } else {
      this.results.push({ commandId: command.id, result: await runCheck(command, { dockerHost: this.deps.dockerHost }) });
    }

    this.wakeReport?.();
  }

  private async reportLoop() {
    let failures = 0;

    for (;;) {
      failures = (await this.reportOnce()) ? 0 : failures + 1;
      // A scan that finished during the report goes out at once, so a freshly connected server shows its backends in seconds.
      await this.sleepUntilWoken(failures ? backoffDelay(failures) : this.discovered ? 0 : REPORT_EVERY_MS);
    }
  }

  private async commandLoop() {
    let failures = 0;

    for (;;) {
      try {
        for (const command of await this.deps.client.pollCommands()) await this.handleCommand(command);
        failures = 0;
      } catch (error) {
        failures += 1;
        this.markFailed(error);
        await sleep(backoffDelay(failures));
      }
    }
  }

  private async checkLoop() {
    for (;;) {
      if (this.services.length) {
        this.queuedChecks = [...this.queuedChecks, ...(await this.deps.check(this.services, this.deps.dockerHost))].slice(-MAX_QUEUED_CHECKS);
      }
      await sleep(this.services.length ? this.checkEveryMs : NO_SERVICES_RETRY_MS);
    }
  }

  private async discoverLoop() {
    // The first scan runs right at the start, it does not wait for the interval the backend names in its first answer.
    for (;;) {
      this.discovered = await this.deps.scan(this.deps.dockerHost);
      if (this.connected) this.wakeReport?.();
      await sleep(this.discoverEveryMs);
    }
  }

  private sleepUntilWoken(ms: number) {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wakeReport = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.wakeReport = done;
    });
  }

  private markConnected() {
    if (!this.connected) {
      this.deps.log(`Connected to the backend, ${this.services.length} backend(s) to check${this.latestVersion && this.latestVersion !== AGENT_VERSION ? `, newer agent ${this.latestVersion} available` : ""}`);
    }
    this.connected = true;
    this.lastError = null;
  }

  /** Logs a problem once, not every 15 seconds, and says when it is over. */
  private markFailed(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== this.lastError) this.deps.log(message);
    this.lastError = message;
    this.connected = false;
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}
