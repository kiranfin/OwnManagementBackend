import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateConnectDto } from "./dto/connect.dto";
import { publicBaseUrl } from "./public-base-url";
import { ConnectCommand, ConnectStatus, ServerConnectService } from "./server-connect.service";

/** "Server verbinden" from the app: a command to run on the server, and what it connected so far. */
@UseGuards(JwtAuthGuard)
@Controller("server/connect")
export class ServerConnectController {
  constructor(
    private readonly config: ConfigService,
    private readonly connect: ServerConnectService
  ) {}

  /** The previous open command of the user stops working. With `serverId` the command is for that server only. */
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateConnectDto, @Req() request: Request): Promise<ConnectCommand> {
    return this.connect.createCode(user.id, publicBaseUrl(this.config.get<string | undefined>("PUBLIC_BASE_URL"), request), dto.serverId);
  }

  @Get(":connectId")
  status(@CurrentUser() user: AuthenticatedUser, @Param("connectId") connectId: string): Promise<ConnectStatus> {
    return this.connect.status(user.id, connectId);
  }
}
