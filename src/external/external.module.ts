import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CocController } from "./coc.controller";
import { ExternalBackendClient } from "./external-backend.client";
import { TischtennisController } from "./tischtennis.controller";

/** Passes the CoC and Tischtennis backends through, only for signed in users. */
@Module({
  controllers: [CocController, TischtennisController],
  imports: [AuthModule],
  providers: [ExternalBackendClient]
})
export class ExternalModule {}
