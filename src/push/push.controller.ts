import { Body, Controller, Delete, Param, Put, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { RegisterDeviceDto } from "./dto/register-device.dto";
import { PushService } from "./push.service";

@UseGuards(JwtAuthGuard)
@Controller("push")
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Put("devices")
  register(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterDeviceDto) {
    return this.pushService.registerDevice(user.id, dto.token, dto.platform);
  }

  @Delete("devices/:token")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("token") token: string) {
    return this.pushService.removeDevice(user.id, token);
  }
}
