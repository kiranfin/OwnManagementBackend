import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CocTagParams } from "./dto/external.params";
import { ExternalBackend, ExternalBackendClient } from "./external-backend.client";

/** The routes of the CoC Tracker backend the app uses, under `/api/coc`. */
@UseGuards(JwtAuthGuard)
@Controller("coc/v1")
export class CocController {
  constructor(
    private readonly configService: ConfigService,
    private readonly client: ExternalBackendClient
  ) {}

  @Get("players/:tag")
  player(@Param() { tag }: CocTagParams) {
    return this.client.get(this.backend(), `/v1/players/${tag}`);
  }

  @Get("clans/:tag/war")
  war(@Param() { tag }: CocTagParams) {
    return this.client.get(this.backend(), `/v1/clans/${tag}/war`);
  }

  @Get("clans/:tag/cwl")
  cwl(@Param() { tag }: CocTagParams) {
    return this.client.get(this.backend(), `/v1/clans/${tag}/cwl`);
  }

  @Get("cwl/wars/:tag")
  cwlWar(@Param() { tag }: CocTagParams) {
    return this.client.get(this.backend(), `/v1/cwl/wars/${tag}`);
  }

  private backend(): ExternalBackend {
    const url = this.configService.get<string>("COC_API_URL");
    const key = this.configService.get<string>("COC_APP_KEY");

    // Without the key the other backend refuses everything, so the module counts as not set up.
    return { headers: { "X-App-Key": key ?? "" }, label: "Clash of Clans", url: key ? url : undefined };
  }
}
