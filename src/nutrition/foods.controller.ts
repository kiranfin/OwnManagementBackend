import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CustomFoodsService } from "./custom-foods.service";
import { CreateFoodDto } from "./dto/custom-food.dto";
import { RecentFoodsQueryDto, SearchFoodsQueryDto } from "./dto/search-foods-query.dto";
import { FoodsService } from "./foods.service";

const DEFAULT_RECENT_LIMIT = 20;

@UseGuards(JwtAuthGuard)
@Controller("nutrition/foods")
export class FoodsController {
  constructor(
    private readonly foods: FoodsService,
    private readonly customFoods: CustomFoodsService
  ) {}

  @Get("search")
  search(@CurrentUser() user: AuthenticatedUser, @Query() query: SearchFoodsQueryDto) {
    return this.foods.search(user.id, query.q, query.page ?? 1);
  }

  @Get("barcode/:code")
  byBarcode(@CurrentUser() user: AuthenticatedUser, @Param("code") code: string) {
    return this.foods.byBarcode(user.id, code);
  }

  @Get("recent")
  recent(@CurrentUser() user: AuthenticatedUser, @Query() query: RecentFoodsQueryDto) {
    return this.foods.recent(user.id, query.limit ?? DEFAULT_RECENT_LIMIT);
  }

  @Get("favorites")
  favorites(@CurrentUser() user: AuthenticatedUser) {
    return this.foods.favorites(user.id);
  }

  @Get("custom")
  listCustom(@CurrentUser() user: AuthenticatedUser) {
    return this.customFoods.list(user.id);
  }

  @Post()
  createCustom(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateFoodDto) {
    return this.customFoods.create(user.id, dto);
  }

  @Patch(":id")
  updateCustom(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: CreateFoodDto) {
    return this.customFoods.update(user.id, id, dto);
  }

  @Delete(":id")
  removeCustom(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.customFoods.remove(user.id, id);
  }

  /** `id` is a food id or "off:<code>" for an Open Food Facts product that is not stored yet. */
  @Put(":id/favorite")
  addFavorite(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.foods.addFavorite(user.id, id);
  }

  @Delete(":id/favorite")
  removeFavorite(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.foods.removeFavorite(user.id, id);
  }
}
