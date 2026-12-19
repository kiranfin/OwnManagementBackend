import { Injectable, Logger } from "@nestjs/common";
import { FinanceConnection, FinanceConnectionKind } from "@prisma/client";
import { Flow } from "./fints/fints-flow";
import { FintsSyncService } from "./fints/fints-sync.service";
import { ScalableSyncService } from "./scalable/scalable-sync.service";

/** One entry point to read a connection, whatever it connects to. */
@Injectable()
export class FinanceSyncService {
  private readonly logger = new Logger(FinanceSyncService.name);

  constructor(
    private readonly fints: FintsSyncService,
    private readonly scalable: ScalableSyncService
  ) {}

  /** Never throws. `interactive` is true when a person waits for it and can approve on the phone. */
  sync(connection: FinanceConnection, interactive: boolean, now = new Date()): Promise<Flow<void>> {
    return connection.kind === FinanceConnectionKind.FINTS ? this.fints.sync(connection, interactive, now) : this.scalable.sync(connection, now);
  }

  /** Reads in the background and lets the answer go first. A bank that wants an approval is noticed through the connection status. */
  syncInBackground(connection: FinanceConnection): void {
    void this.sync(connection, false).catch((error: unknown) => this.logger.warn(`Background sync failed: ${error instanceof Error ? error.message : "unknown error"}`));
  }
}
