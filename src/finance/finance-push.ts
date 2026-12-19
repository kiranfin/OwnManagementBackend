import { PushPayload } from "../push/push.service";
import { FAILURE_PUSH_AFTER_MS, REMINDER_LEAD_MS } from "./finance.constants";

const data = { module: "finance" } as const;

/** What the reminders need to know about a connection. */
export type ReminderInput = {
  expiresAt: Date | null;
  failingSince: Date | null;
  failurePushedAt: Date | null;
  kind: "FINTS" | "SCALABLE";
  reminderSentAt: Date | null;
  status: "ERROR" | "EXPIRED" | "NEEDS_APPROVAL" | "OK";
};

export const scalableExpiresPush = (): PushPayload => ({ body: "Zum Anmelden die Finanzen öffnen, sonst wird der Stand morgen alt", data, title: "Scalable läuft morgen ab" });

export const approvalPush = (): PushPayload => ({ body: "Bitte in der Banking App freigeben, dann wird der Stand aktualisiert", data, title: "Kreissparkasse möchte eine Bestätigung" });

export const failurePush = (kind: "FINTS" | "SCALABLE"): PushPayload => ({
  body: kind === "FINTS" ? "Die Kreissparkasse lässt sich seit gestern nicht abrufen" : "Scalable lässt sich seit gestern nicht abrufen",
  data,
  title: "Abruf klappt seit gestern nicht"
});

/** The Scalable login ends in 24 hours or less and the reminder has not gone out for this login yet. */
export function expiryReminderDue(connection: ReminderInput, now: Date): boolean {
  if (connection.kind !== "SCALABLE" || connection.status !== "OK" || connection.reminderSentAt || !connection.expiresAt) return false;

  const left = connection.expiresAt.getTime() - now.getTime();

  return left > 0 && left <= REMINDER_LEAD_MS;
}

/** The connection has failed for a day and nobody was told yet. */
export function failureReminderDue(connection: ReminderInput, now: Date): boolean {
  return connection.status === "ERROR" && !connection.failurePushedAt && connection.failingSince !== null && now.getTime() - connection.failingSince.getTime() >= FAILURE_PUSH_AFTER_MS;
}
