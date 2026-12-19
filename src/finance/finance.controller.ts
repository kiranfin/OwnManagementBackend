import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ConnectFintsDto } from "./dto/connect-fints.dto";
import { DepotQueryDto } from "./dto/depot-query.dto";
import { SelectPortfolioDto } from "./dto/select-portfolio.dto";
import { TransactionsQueryDto } from "./dto/transactions-query.dto";
import { VisibleAccountsDto } from "./dto/visible-accounts.dto";
import { FinanceAccountsService } from "./finance-accounts.service";
import { FinanceConnectionsService } from "./finance-connections.service";
import { FinanceDepotService } from "./finance-depot.service";
import { FinanceOverviewService } from "./finance-overview.service";
import { FintsConnectService } from "./fints/fints-connect.service";
import { FintsPendingService } from "./fints/fints-pending.service";
import { ScalableConnectService } from "./scalable/scalable-connect.service";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";

const DEFAULT_RANGE = "1M";

/**
 * Finanzen, read only. Every route only reads or connects; there is no route that moves money, trades or changes a
 * savings plan, and none may be added (the read-only scan spec guards this).
 */
@UseGuards(JwtAuthGuard)
@Controller("finance")
export class FinanceController {
  constructor(
    private readonly overview: FinanceOverviewService,
    private readonly accounts: FinanceAccountsService,
    private readonly depot: FinanceDepotService,
    private readonly connections: FinanceConnectionsService,
    private readonly fintsConnect: FintsConnectService,
    private readonly fintsPending: FintsPendingService,
    private readonly scalableConnect: ScalableConnectService
  ) {}

  @Get("overview")
  getOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.overview.get(user.id);
  }

  @Get("accounts/:id")
  getAccount(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.accounts.get(user.id, id);
  }

  @Get("accounts/:id/transactions")
  listTransactions(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Query() query: TransactionsQueryDto) {
    return this.accounts.listTransactions(user.id, id, query);
  }

  @Get("transactions/:id")
  getTransaction(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.accounts.getTransaction(user.id, id);
  }

  @Get("depot")
  getDepot(@CurrentUser() user: AuthenticatedUser, @Query() query: DepotQueryDto) {
    return this.depot.get(user.id, query.range ?? DEFAULT_RANGE);
  }

  @Get("holdings/:id")
  getHolding(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.depot.getHolding(user.id, id);
  }

  @Get("connections")
  listConnections(@CurrentUser() user: AuthenticatedUser) {
    return this.connections.list(user.id);
  }

  @Delete("connections/:id")
  removeConnection(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.connections.remove(user.id, id);
  }

  @HttpCode(200)
  @Post("connections/:id/sync")
  syncConnection(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.connections.syncNow(user.id, id);
  }

  @Put("connections/:id/accounts")
  setVisibleAccounts(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: VisibleAccountsDto) {
    return this.connections.setVisible(user.id, id, dto.visibleIds);
  }

  @Put("connections/:id/portfolio")
  choosePortfolio(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: SelectPortfolioDto) {
    return this.scalableConnect.choosePortfolio(user.id, id, dto.portfolioId);
  }

  @HttpCode(200)
  @Post("fints/connect")
  connectFints(@CurrentUser() user: AuthenticatedUser, @Body() dto: ConnectFintsDto) {
    return this.fintsConnect.connect(user.id, dto);
  }

  @Get("fints/pending/:id")
  pollFints(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.fintsPending.poll(user.id, id);
  }

  @HttpCode(200)
  @Post("scalable/login")
  startScalableLogin(@CurrentUser() user: AuthenticatedUser) {
    return this.scalableConnect.startLogin(user.id);
  }

  @Get("scalable/login/:id")
  pollScalableLogin(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.scalableConnect.pollLogin(user.id, id);
  }
}
