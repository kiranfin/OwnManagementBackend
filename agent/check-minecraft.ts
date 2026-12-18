import { connect } from "node:net";
import { failure, success, timeoutText } from "./check-result";
import { HostPort, parseHostPort } from "./host-port";
import { buildStatusRequest, MinecraftStatus, parseStatus, readStatusFrame } from "./minecraft-protocol";
import { HealthCheckResult } from "./types";

export const MINECRAFT_PORT = 25565;
/** A status answer carries the server icon as base64, a few ten kilobytes. */
const MAX_ANSWER_BYTES = 512 * 1024;

type PingFailureReason = "timeout" | "refused" | "not_minecraft" | "error";

export type PingOutcome =
  | { ok: true; status: MinecraftStatus; latencyMs: number }
  | { ok: false; reason: PingFailureReason; error: string; latencyMs: number | null };

/** One Server List Ping. Never throws. The timeout covers the whole exchange, so a server that drips bytes cannot hang a check. */
export function pingMinecraft({ host, port }: HostPort, timeoutMs: number): Promise<PingOutcome> {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = connect({ host, port });
    let received = Buffer.alloc(0);
    let settled = false;

    const finish = (outcome: PingOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(outcome);
    };
    const fail = (reason: PingFailureReason, error: string) => finish({ error, latencyMs: Date.now() - started, ok: false, reason });
    const timer = setTimeout(() => fail("timeout", timeoutText(timeoutMs)), timeoutMs);

    socket.on("connect", () => socket.write(buildStatusRequest(host, port)));
    socket.on("data", (chunk: Buffer) => {
      received = Buffer.concat([received, chunk]);
      const frame = readStatusFrame(received, MAX_ANSWER_BYTES);

      if (frame.state === "incomplete") return;

      const status = frame.state === "complete" ? parseStatus(frame.json) : null;
      if (status) finish({ latencyMs: Date.now() - started, ok: true, status });
      else fail("not_minecraft", "Der Port antwortet nicht wie ein Minecraft Server");
    });
    socket.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED") fail("refused", "Verbindung abgelehnt");
      else fail("error", error.code ?? error.message);
    });
    socket.on("close", () => fail("error", received.length ? "Verbindung vorzeitig geschlossen" : "Verbindung ohne Antwort geschlossen"));
  });
}

/** The check of the Minecraft kind. `localListening` is the answer of the /proc lookup for this port, null when unknown. */
export async function checkMinecraft(target: string, timeoutMs: number, localListening: boolean | null): Promise<HealthCheckResult> {
  const address = parseHostPort(target, MINECRAFT_PORT);
  if (!address) return failure({ error: "Ungültige Adresse", reason: "error" });

  if (localListening === false) {
    return failure({ error: `Auf Port ${address.port} läuft kein Prozess`, processRunning: false, reason: "process_missing" });
  }

  const outcome = await pingMinecraft(address, timeoutMs);
  if (!outcome.ok) return failure({ error: outcome.error, latencyMs: outcome.latencyMs, processRunning: localListening, reason: outcome.reason });

  const { motd, players, version } = outcome.status;

  return success({
    details: { ...(motd ? { motd } : {}), players, ...(version ? { version } : {}) },
    latencyMs: outcome.latencyMs,
    processRunning: localListening
  });
}
