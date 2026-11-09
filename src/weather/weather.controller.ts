import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { WeatherForecastQueryDto } from "./dto/weather-forecast-query.dto";
import { WeatherLocationSearchQueryDto } from "./dto/weather-location-search-query.dto";
import { WeatherService } from "./weather.service";

@UseGuards(JwtAuthGuard)
@Controller("weather")
export class WeatherController {
  constructor(private readonly weatherService: WeatherService) {}

  @Get("forecast")
  getForecast(@Query() query: WeatherForecastQueryDto) {
    return this.weatherService.getForecast(query);
  }

  @Get("locations/search")
  searchLocations(@Query() query: WeatherLocationSearchQueryDto) {
    return this.weatherService.searchLocations(query);
  }
}
