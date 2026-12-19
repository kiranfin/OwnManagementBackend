import { BadGatewayException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { FinanceConnection, FinanceConnectionKind, FinanceConnectionStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { readScalableState, toJson } from "../finance-state";
import { SCALABLE_LOGIN_TTL_MS, SCALABLE_SESSION_MS } from "../finance.constants";
import { ScPortfolio, mapPortfolios } from "./scalable-mapper";
import { ScalableSyncService } from "./scalable-sync.service";
import { LoginProcess, ScRunner } from "./sc-runner";
import { parseLoginPrompt } from "./sc-login-output";

const PROMPT_WAIT_MS = 15_000;
const PROMPT_POLL_MS = 200;

export type ScalableLoginStart = { code: string | null; expiresAt: Date; loginId: string; url: string };
export type ScalableLoginState =
  | { status: "waiting" }
  | { status: "expired" }
  | { message: string; status: "failed" }
  | { connectionId: string; portfolios: ScPortfolio[]; status: "done" };

type RunningLogin = { expiresAt: number; login: LoginProcess; userId: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Connects Scalable. The person completes the device login in their own browser, the backend only starts the CLI and
 * shows the code. The login id is the id of the connection, it also names the CLI folder with the session.
 */
@Injectable()
export class ScalableConnectService {
  private readonly logger = new Logger(ScalableConnectService.name);
  private readonly logins = new Map<string, RunningLogin>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: ScRunner,
    private readonly sync: ScalableSyncService
  ) {}

  /** Starts a login on the existing Scalable connection (for example after it expired), or on a new one. */
  async startLogin(userId: string, now = new Date()): Promise<ScalableLoginStart> {
    const existing = await this.prisma.financeConnection.findFirst({ where: { kind: FinanceConnectionKind.SCALABLE, userId } });
    const connection =
      existing ??
      (await this.prisma.financeConnection.create({ data: { kind: FinanceConnectionKind.SCALABLE, state: toJson({ loginAt: null, portfolioId: null }), status: FinanceConnectionStatus.NEEDS_APPROVAL, userId } }));

    this.logins.get(connection.id)?.login.child.kill();

    const login = await this.runner.startLogin(connection.id);
    const prompt = await this.waitForPrompt(login);

    if (!prompt) {
      login.child.kill();
      await this.dropIfNew(connection);
      throw new BadGatewayException("Der Scalable Login ließ sich nicht starten. Bitte versuch es später noch einmal.");
    }

    const expiresAt = new Date(now.getTime() + SCALABLE_LOGIN_TTL_MS);

    this.logins.set(connection.id, { expiresAt: expiresAt.getTime(), login, userId });

    return { code: prompt.code, expiresAt, loginId: connection.id, url: prompt.url };
  }

  /** The app asks every few seconds. Done means the browser login worked and the portfolios can be chosen. */
  async pollLogin(userId: string, loginId: string, now = new Date()): Promise<ScalableLoginState> {
    const running = this.logins.get(loginId);

    if (!running || running.userId !== userId) throw new NotFoundException("Dieser Scalable Login läuft nicht mehr. Bitte noch einmal starten.");

    const connection = await this.owned(userId, loginId);

    if (running.login.exitCode === null) {
      if (now.getTime() <= running.expiresAt) return { status: "waiting" };

      running.login.child.kill();
      this.logins.delete(loginId);
      await this.dropIfNew(connection);

      return { status: "expired" };
    }

    this.logins.delete(loginId);

    if (running.login.exitCode !== 0) {
      await this.dropIfNew(connection);
      return { message: "Der Login bei Scalable hat nicht geklappt.", status: "failed" };
    }

    return this.finishLogin(connection, now);
  }

  /** Picks the depot to read, switches the connection on and starts the first read in the background. */
  async choosePortfolio(userId: string, connectionId: string, portfolioId: string, now = new Date()): Promise<{ connectionId: string }> {
    const connection = await this.owned(userId, connectionId);
    const portfolios = mapPortfolios(await this.runner.runJson(connection.id, "portfolios"));

    if (!portfolios.some((portfolio) => portfolio.id === portfolioId)) throw new UnprocessableEntityException("Dieses Depot gehört nicht zu deinem Scalable Konto.");

    await this.runner.runJson(connection.id, "selectPortfolio", { portfolioId });

    const state = readScalableState(connection.state);
    const updated = await this.prisma.financeConnection.update({
      data: { state: toJson({ ...state, portfolioId }), status: FinanceConnectionStatus.OK },
      where: { id: connection.id }
    });

    void this.sync.sync(updated, now).catch((error: unknown) => this.logger.warn(`First Scalable read failed: ${error instanceof Error ? error.message : "unknown error"}`));

    return { connectionId: connection.id };
  }

  private async finishLogin(connection: FinanceConnection, now: Date): Promise<ScalableLoginState> {
    // A finished login only counts when the CLI also knows the person now.
    try {
      await this.runner.runJson(connection.id, "whoami");
    } catch {
      await this.dropIfNew(connection);
      return { message: "Der Login bei Scalable ist nicht angekommen.", status: "failed" };
    }

    const state = readScalableState(connection.state);
    const updated = await this.prisma.financeConnection.update({
      data: {
        expiresAt: new Date(now.getTime() + SCALABLE_SESSION_MS),
        failingSince: null,
        failurePushedAt: null,
        lastError: null,
        reminderSentAt: null,
        state: toJson({ ...state, loginAt: now.toISOString() }),
        status: state.portfolioId ? FinanceConnectionStatus.OK : FinanceConnectionStatus.NEEDS_APPROVAL
      },
      where: { id: connection.id }
    });

    if (state.portfolioId) {
      void this.sync.sync(updated, now).catch((error: unknown) => this.logger.warn(`Scalable read after login failed: ${error instanceof Error ? error.message : "unknown error"}`));
      return { connectionId: connection.id, portfolios: [], status: "done" };
    }

    return { connectionId: connection.id, portfolios: mapPortfolios(await this.runner.runJson(connection.id, "portfolios")), status: "done" };
  }

  private async waitForPrompt(login: LoginProcess): Promise<ReturnType<typeof parseLoginPrompt>> {
    for (let waited = 0; waited < PROMPT_WAIT_MS; waited += PROMPT_POLL_MS) {
      const prompt = parseLoginPrompt(login.output);

      if (prompt) return prompt;

      if (login.exitCode !== null) return null;

      await sleep(PROMPT_POLL_MS);
    }

    return null;
  }

  private async owned(userId: string, id: string): Promise<FinanceConnection> {
    const connection = await this.prisma.financeConnection.findFirst({ where: { id, kind: FinanceConnectionKind.SCALABLE, userId } });

    if (!connection) throw new NotFoundException("Diese Verbindung gibt es nicht.");

    return connection;
  }

  /** A login that never finished leaves nothing behind: no row and no CLI folder. A connection that worked before stays. */
  private async dropIfNew(connection: FinanceConnection): Promise<void> {
    if (readScalableState(connection.state).portfolioId) return;

    await this.prisma.financeConnection.deleteMany({ where: { id: connection.id } });
    await this.runner.removeFolder(connection.id);
  }
}
