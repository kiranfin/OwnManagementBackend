import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { WeatherController } from "./weather.controller";
import { WeatherService } from "./weather.service";

@Module({
  controllers: [WeatherController],
  imports: [AuthModule],
  providers: [WeatherService]
})
export class WeatherModule {}
