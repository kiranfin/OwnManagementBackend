import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PushModule } from "../push/push.module";
import { FinanceAccountsService } from "./finance-accounts.service";
import { FinanceBook } from "./finance-book.service";
import { FinanceChartService } from "./finance-chart.service";
import { FinanceConnectionsService } from "./finance-connections.service";
import { FinanceCrypto } from "./finance-crypto";
import { FinanceDepotService } from "./finance-depot.service";
import { FinanceOverviewService } from "./finance-overview.service";
import { FinanceSyncScheduler } from "./finance-sync.scheduler";
import { FinanceSyncService } from "./finance-sync.service";
import { FinanceController } from "./finance.controller";
import { FintsConnectService } from "./fints/fints-connect.service";
import { FintsDialogStore } from "./fints/fints-dialog.store";
import { FintsPendingService } from "./fints/fints-pending.service";
import { FintsSyncService } from "./fints/fints-sync.service";
import { ScRunner } from "./scalable/sc-runner";
import { ScalableConnectService } from "./scalable/scalable-connect.service";
import { ScalableSyncService } from "./scalable/scalable-sync.service";

/** Finanzen: bank account through FinTS and depot through the Scalable CLI, both strictly read only. */
@Module({
  imports: [AuthModule, PushModule],
  controllers: [FinanceController],
  providers: [
    FinanceAccountsService,
    FinanceBook,
    FinanceChartService,
    FinanceConnectionsService,
    FinanceCrypto,
    FinanceDepotService,
    FinanceOverviewService,
    FinanceSyncScheduler,
    FinanceSyncService,
    FintsConnectService,
    FintsDialogStore,
    FintsPendingService,
    FintsSyncService,
    ScRunner,
    ScalableConnectService,
    ScalableSyncService
  ]
})
export class FinanceModule {}
