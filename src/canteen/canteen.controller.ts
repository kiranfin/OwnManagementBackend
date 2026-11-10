import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CanteenService } from "./canteen.service";
import { CanteenMenuQueryDto } from "./dto/canteen-menu-query.dto";

@UseGuards(JwtAuthGuard)
@Controller("canteen")
export class CanteenController {
  constructor(private readonly canteenService: CanteenService) {}

  @Get("locations")
  getLocations() {
    return this.canteenService.getLocations();
  }

  @Get("menu")
  getMenu(@Query() query: CanteenMenuQueryDto) {
    return this.canteenService.getMenu(query.locationId, query.date);
  }

  /** Next day with a menu, starting at `date`. Used by the card on Heute. */
  @Get("upcoming")
  getUpcoming(@Query() query: CanteenMenuQueryDto) {
    return this.canteenService.getUpcoming(query.locationId, query.date);
  }
}
