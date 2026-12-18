import { GatewayTimeoutException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { HealthResultDto } from "./dto/agent.dto";
import { CheckPayload } from "./agent-payload";

/** How long the app waits for an agent to answer a test, check or scan. */
export const COMMAND_TIMEOUT_MS = 20 * 1000;
/** How long an agent's poll request is held open when nothing is queued. */
export const POLL_HOLD_MS = 25 * 1000;

export type AgentCommand =
  | ({ id: string; type: "test" } & CheckPayload)
  | ({ id: string; type: "check"; serviceId: string } & CheckPayload)
  | { id: string; type: "discover" };

type CommandInput = AgentCommand extends infer Command ? (Command extends { id: string } ? Omit<Command, "id"> : never) : never;
type Pending = { agentId: string; resolve: (result: HealthResultDto | null) => void; timer: NodeJS.Timeout };

/**
 * Work the app wants an agent to do right now. The backend never calls an agent (it may sit behind NAT), so
 * commands wait here until the agent's long poll picks them up, and the answer comes back in its next report.
 * Everything is keyed by the agent: one agent can serve the servers of several accounts. `name` is the server the
 * account asked about, it only goes into the timeout message.
 */
@Injectable()
export class AgentCommandsService {
  private readonly queues = new Map<string, AgentCommand[]>();
  private readonly pending = new Map<string, Pending>();
  private readonly wakeups = new Map<string, Set<() => void>>();

  /** Queues a command and waits for the agent's answer. Rejects with 504 when the agent stays silent. */
  request(target: { agentId: string; name: string }, input: CommandInput): Promise<HealthResultDto | null> {
    const command = { ...input, id: randomUUID() } as AgentCommand;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(command.id);
        this.queues.set(target.agentId, (this.queues.get(target.agentId) ?? []).filter((queued) => queued.id !== command.id));
        reject(new GatewayTimeoutException(`Der Agent auf ${target.name} hat nicht geantwortet`));
      }, COMMAND_TIMEOUT_MS);
      // A scan asked for right after enroll may never be answered, that must not keep a stopping process alive.
      timer.unref();

      this.pending.set(command.id, { agentId: target.agentId, resolve, timer });
      this.queues.set(target.agentId, [...(this.queues.get(target.agentId) ?? []), command]);
      this.wakeups.get(target.agentId)?.forEach((wake) => wake());
    });
  }

  /** The agent's long poll: answers at once when commands are queued, otherwise holds until one arrives. */
  async poll(agentId: string, aborted: AbortSignal): Promise<AgentCommand[]> {
    if (!this.queues.get(agentId)?.length) await this.waitForWork(agentId, aborted);
    return this.drain(agentId);
  }

  /** Called with the answers of a report. An agent can only answer commands that were queued for itself. */
  complete(agentId: string, commandId: string, result: HealthResultDto | null) {
    const pending = this.pending.get(commandId);
    if (!pending || pending.agentId !== agentId) return;

    clearTimeout(pending.timer);
    this.pending.delete(commandId);
    pending.resolve(result);
  }

  private drain(agentId: string) {
    const commands = this.queues.get(agentId) ?? [];
    this.queues.delete(agentId);
    return commands;
  }

  private waitForWork(agentId: string, aborted: AbortSignal) {
    if (aborted.aborted) return Promise.resolve();

    return new Promise<void>((resolve) => {
      const wakeups = this.wakeups.get(agentId) ?? new Set<() => void>();
      this.wakeups.set(agentId, wakeups);

      const done = () => {
        clearTimeout(timer);
        wakeups.delete(done);
        aborted.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, POLL_HOLD_MS);

      wakeups.add(done);
      aborted.addEventListener("abort", done);
    });
  }
}
