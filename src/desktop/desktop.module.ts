import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DesktopReleaseStore } from "./desktop-release.store";
import { DesktopController } from "./desktop.controller";
import { ReleaseTokenGuard } from "./release-token.guard";

@Module({
  imports: [AuthModule],
  controllers: [DesktopController],
  providers: [DesktopReleaseStore, ReleaseTokenGuard]
})
export class DesktopModule {}
