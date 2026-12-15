import { Body, Controller, Get, Header, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { AgentBundle, AgentBundleService } from "./agent-bundle.service";
import { AgentCommand, AgentCommandsService } from "./agent-commands.service";
import { AgentIngestService, AgentReportAnswer } from "./agent-ingest.service";
import { AgentServer, AgentTokenGuard, CurrentAgentServer } from "./agent-token.guard";
import { AgentReportDto } from "./dto/agent.dto";

/** What the agents on the servers talk to. They have no user account, only a token (see `AgentTokenGuard`). */
@Controller("agent")
export class AgentController {
  constructor(
    private readonly bundle: AgentBundleService,
    private readonly commands: AgentCommandsService,
    private readonly ingest: AgentIngestService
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

  /** Public on purpose: it contains the backend's address and no secret, the token is an argument of the script. */
  @Get("install.sh")
  @Header("Content-Type", "text/x-shellscript; charset=utf-8")
  installScript(): string {
    return this.bundle.installScript();
  }

  @Get("bundle")
  getBundle(): AgentBundle {
    return this.bundle.bundle();
  }
}
