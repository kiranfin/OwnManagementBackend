import { Body, Controller, Get, Header, HttpCode, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import { AgentBundle, AgentBundleService } from "./agent-bundle.service";
import { AgentCommand, AgentCommandsService } from "./agent-commands.service";
import { AgentIngestService, AgentReportAnswer } from "./agent-ingest.service";
import { AgentServer, AgentTokenGuard, CurrentAgentServer } from "./agent-token.guard";
import { AgentReportDto } from "./dto/agent.dto";
import { ConnectProgressDto, EnrollDto } from "./dto/connect.dto";
import { normalizeConnectCode } from "./connect-code";
import { EnrollRateLimit } from "./enroll-rate-limit";
import { publicBaseUrl } from "./public-base-url";
import { EnrollAnswer, ServerConnectService } from "./server-connect.service";

const SHELL_SCRIPT = "text/x-shellscript; charset=utf-8";

/** What the agents on the servers talk to. They have no user account, only a token (see `AgentTokenGuard`). */
@Controller("agent")
export class AgentController {
  constructor(
    private readonly bundle: AgentBundleService,
    private readonly commands: AgentCommandsService,
    private readonly config: ConfigService,
    private readonly connect: ServerConnectService,
    private readonly ingest: AgentIngestService,
    private readonly rateLimit: EnrollRateLimit
  ) {}

  /** Every 15 seconds: stats, check results and answers to commands. The answer is the agent's configuration. */
  @Post("report")
  @HttpCode(200)
  @UseGuards(AgentTokenGuard)
  report(@CurrentAgentServer() server: AgentServer, @Body() dto: AgentReportDto): Promise<AgentReportAnswer> {
    return this.ingest.handleReport(server, dto);
  }

  /** Long poll: held open up to 25 seconds, answers at once when the app asked for a test, check or scan. */
  @Get("commands")
  @UseGuards(AgentTokenGuard)
  commandsFor(@CurrentAgentServer() server: AgentServer, @Req() request: Request): Promise<AgentCommand[]> {
    const hangUp = new AbortController();
    request.on("close", () => hangUp.abort());
    return this.commands.poll(server.id, hangUp.signal);
  }

  /** Public on purpose: it contains the backend's address and no secret. Without a code it only updates or removes an agent. */
  @Get("install.sh")
  @Header("Content-Type", SHELL_SCRIPT)
  installScript(@Req() request: Request): string {
    return this.bundle.installScript(this.baseUrl(request));
  }

  /**
   * The command the app shows: `curl .../agent/i/<code> | sudo bash`. A code that is unknown or expired answers a tiny
   * script that prints why, because `curl -f` would only print an exit code and the user would not learn what went wrong.
   */
  @Get("i/:code")
  @Header("Content-Type", SHELL_SCRIPT)
  async installScriptFor(@Param("code") code: string, @Req() request: Request): Promise<string> {
    this.rateLimit.consume(request.ip ?? "unknown");

    // Only the normalized code (letters and digits of the alphabet) ever goes into the script, never what the URL said.
    const normalized = normalizeConnectCode(code);

    return (await this.connect.scriptFetched(normalized)) ? this.bundle.installScript(this.baseUrl(request), normalized) : this.bundle.invalidCodeScript();
  }

  /** The install script says why it stopped, so the app can show it instead of waiting. No login, the code is the proof. */
  @Post("progress")
  @HttpCode(200)
  async progress(@Body() dto: ConnectProgressDto, @Req() request: Request): Promise<{ success: true }> {
    this.rateLimit.consume(request.ip ?? "unknown");
    await this.connect.scriptFailed(dto.code, dto.reason);
    return { success: true };
  }

  /** The install script trades the code for this server's token. No login, the code is the proof. */
  @Post("enroll")
  @HttpCode(200)
  enroll(@Body() dto: EnrollDto, @Req() request: Request): Promise<EnrollAnswer> {
    this.rateLimit.consume(request.ip ?? "unknown");
    return this.connect.enroll(dto, request.ip);
  }

  @Get("bundle")
  getBundle(): AgentBundle {
    return this.bundle.bundle();
  }

  private baseUrl(request: Request): string {
    return publicBaseUrl(this.config.get<string | undefined>("PUBLIC_BASE_URL"), request);
  }
}
