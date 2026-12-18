import { connect } from "node:net";
import { failure, success, timeoutText } from "./check-result";
import { parseHostPort } from "./host-port";
import { HealthCheckResult } from "./types";

/** The check of the Port kind: only a TCP connect, for databases and everything that does not speak HTTP. */
export function checkTcp(target: string, timeoutMs: number, localListening: boolean | null): Promise<HealthCheckResult> {
  const address = parseHostPort(target);
  if (!address) return Promise.resolve(failure({ error: "Ungültige Adresse", reason: "error" }));

  if (localListening === false) {
    return Promise.resolve(failure({ error: `Auf Port ${address.port} läuft kein Prozess`, processRunning: false, reason: "process_missing" }));
  }

  return new Promise((resolve) => {
    const started = Date.now();
    const socket = connect(address);
    let settled = false;

    const finish = (result: HealthCheckResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const fail = (reason: "timeout" | "refused" | "error", error: string) =>
      finish(failure({ error, latencyMs: Date.now() - started, processRunning: localListening, reason }));
    const timer = setTimeout(() => fail("timeout", timeoutText(timeoutMs)), timeoutMs);

    socket.on("connect", () => finish(success({ latencyMs: Date.now() - started, processRunning: localListening })));
    socket.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED") fail("refused", "Verbindung abgelehnt");
      else fail("error", error.code ?? error.message);
    });
  });
}
