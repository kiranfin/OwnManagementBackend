import { GatewayTimeoutException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { HealthResultDto } from "./dto/agent.dto";
import { ServiceExpect } from "./server.types";

/** How long the app waits for an agent to answer a test, check or scan. */
export const COMMAND_TIMEOUT_MS = 20 * 1000;
/** How long an agent's poll request is held open when nothing is queued. */
export const POLL_HOLD_MS = 25 * 1000;

export type AgentCommand =
  | { id: string; type: "test"; healthUrl: string; expect: ServiceExpect; timeoutMs: number }
  | { id: string; type: "check"; serviceId: string; healthUrl: string; expect: ServiceExpect; timeoutMs: number }
  | { id: string; type: "discover" };

type CommandInput = AgentCommand extends infer Command ? (Command extends { id: string } ? Omit<Command, "id"> : never) : never;
type Pending = { serverId: string; resolve: (result: HealthResultDto | null) => void; timer: NodeJS.Timeout };

/**
 * Work the app wants an agent to do right now. The backend never calls an agent (it may sit behind NAT), so
 * commands wait here until the agent's long poll picks them up, and the answer comes back in its next report.
 */
@Injectable()
export class AgentCommandsService {
  private readonly queues = new Map<string, AgentCommand[]>();
  private readonly pending = new Map<string, Pending>();
  private readonly wakeups = new Map<string, Set<() => void>>();

  /** Queues a command and waits for the agent's answer. Rejects with 504 when the agent stays silent. */
  request(server: { id: string; name: string }, input: CommandInput): Promise<HealthResultDto | null> {
    const command = { ...input, id: randomUUID() } as AgentCommand;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(command.id);
        this.queues.set(server.id, (this.queues.get(server.id) ?? []).filter((queued) => queued.id !== command.id));
        reject(new GatewayTimeoutException(`Der Agent auf ${server.name} hat nicht geantwortet`));
      }, COMMAND_TIMEOUT_MS);
      // A scan asked for right after enroll may never be answered, that must not keep a stopping process alive.
      timer.unref();

      this.pending.set(command.id, { resolve, serverId: server.id, timer });
      this.queues.set(server.id, [...(this.queues.get(server.id) ?? []), command]);
      this.wakeups.get(server.id)?.forEach((wake) => wake());
    });
  }

  /** The agent's long poll: answers at once when commands are queued, otherwise holds until one arrives. */
  async poll(serverId: string, aborted: AbortSignal): Promise<AgentCommand[]> {
    if (!this.queues.get(serverId)?.length) await this.waitForWork(serverId, aborted);
    return this.drain(serverId);
  }

  /** Called with the answers of a report. An agent can only answer commands of its own server. */
  complete(serverId: string, commandId: string, result: HealthResultDto | null) {
    const pending = this.pending.get(commandId);
    if (!pending || pending.serverId !== serverId) return;

    clearTimeout(pending.timer);
    this.pending.delete(commandId);
    pending.resolve(result);
  }

  private drain(serverId: string) {
    const commands = this.queues.get(serverId) ?? [];
    this.queues.delete(serverId);
    return commands;
  }

  private waitForWork(serverId: string, aborted: AbortSignal) {
    if (aborted.aborted) return Promise.resolve();

    return new Promise<void>((resolve) => {
      const wakeups = this.wakeups.get(serverId) ?? new Set<() => void>();
      this.wakeups.set(serverId, wakeups);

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
