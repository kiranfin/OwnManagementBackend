import { Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { FINTS_PENDING_TTL_MS } from "../finance.constants";
import { Flow } from "./fints-flow";

/** A bank dialog that waits for the approval on the phone. It lives in memory only, a restart simply asks again. */
export type PendingDialog = {
  challenge: string;
  expiresAt: number;
  resume: () => Promise<Flow<unknown>>;
  userId: string;
};

const GONE = "Die Freigabe ist abgelaufen. Bitte noch einmal starten.";

/** Pending dialogs by id. They hold the login of the person in memory for at most 5 minutes. */
@Injectable()
export class FintsDialogStore {
  private readonly dialogs = new Map<string, PendingDialog>();

  create(userId: string, challenge: string, resume: PendingDialog["resume"], now = Date.now()): string {
    this.sweep(now);

    const id = randomBytes(18).toString("base64url");

    this.dialogs.set(id, { challenge, expiresAt: now + FINTS_PENDING_TTL_MS, resume, userId });

    return id;
  }

  /** Another account's id answers like an unknown one, so nobody learns that it exists. */
  get(userId: string, id: string, now = Date.now()): PendingDialog {
    this.sweep(now);

    const dialog = this.dialogs.get(id);

    if (!dialog || dialog.userId !== userId) throw new NotFoundException(GONE);

    return dialog;
  }

  /** Keeps the dialog after another approval round and gives it a fresh lifetime. */
  update(id: string, challenge: string, resume: PendingDialog["resume"], now = Date.now()): void {
    const dialog = this.dialogs.get(id);

    if (dialog) this.dialogs.set(id, { ...dialog, challenge, expiresAt: now + FINTS_PENDING_TTL_MS, resume });
  }

  remove(id: string): void {
    this.dialogs.delete(id);
  }

  private sweep(now: number): void {
    for (const [id, dialog] of this.dialogs) if (dialog.expiresAt <= now) this.dialogs.delete(id);
  }
}
