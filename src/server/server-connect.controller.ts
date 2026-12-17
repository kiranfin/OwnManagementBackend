import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CheckAddressDto, CreateConnectDto } from "./dto/connect.dto";
import { publicBaseUrl } from "./public-base-url";
import { AddressCheck, checkAddress } from "./server-address";
import { ConnectCommand, ConnectStatus, ServerConnectService } from "./server-connect.service";

/** "Server verbinden" from the app: a command to run on the server, and what it connected so far. */
@UseGuards(JwtAuthGuard)
@Controller("server/connect")
export class ServerConnectController {
  constructor(
    private readonly config: ConfigService,
    private readonly connect: ServerConnectService
  ) {}

  /** Format and DNS of what the user typed, for the line under the address field. Nothing is connected to. */
  @Post("check")
  @HttpCode(200)
  check(@Body() dto: CheckAddressDto): Promise<AddressCheck> {
    return checkAddress(dto.address);
  }

  /** A command for the named server. The previous command of the same name stops working. With `serverId` it is for that server only. */
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateConnectDto, @Req() request: Request): Promise<ConnectCommand> {
    return this.connect.createCode(user.id, publicBaseUrl(this.config.get<string | undefined>("PUBLIC_BASE_URL"), request), dto);
  }

  @Get(":connectId")
  status(@CurrentUser() user: AuthenticatedUser, @Param("connectId") connectId: string): Promise<ConnectStatus> {
    return this.connect.status(user.id, connectId);
  }

  /** "Verbindung abbrechen": the command stops working and its waiting row disappears. */
  @Delete(":connectId")
  @HttpCode(204)
  cancel(@CurrentUser() user: AuthenticatedUser, @Param("connectId") connectId: string): Promise<void> {
    return this.connect.cancel(user.id, connectId);
  }
}
