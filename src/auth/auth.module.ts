import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AvatarController } from "./avatar.controller";
import { AvatarService } from "./avatar.service";
import { PasswordCheckService } from "./password-check.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController, AvatarController],
  providers: [AuthService, AvatarService, JwtAuthGuard, PasswordCheckService],
  exports: [AuthService, JwtAuthGuard]
})
export class AuthModule {}
