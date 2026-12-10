import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { BasicFoodsSeed } from "./basic-foods.seed";
import { BodyController } from "./body.controller";
import { BodyService } from "./body.service";
import { CombosController } from "./combos.controller";
import { CombosService } from "./combos.service";
import { CustomFoodsService } from "./custom-foods.service";
import { DiaryController } from "./diary.controller";
import { DiaryService } from "./diary.service";
import { FoodsController } from "./foods.controller";
import { FoodsService } from "./foods.service";
import { OffClient } from "./off.client";
import { StatsService } from "./stats.service";
import { WaterService } from "./water.service";

/** Health module (calories, water, weight, goals). Named nutrition because `/api/health` is the health check. */
@Module({
  imports: [AuthModule],
  controllers: [BodyController, CombosController, DiaryController, FoodsController],
  providers: [BasicFoodsSeed, BodyService, CombosService, CustomFoodsService, DiaryService, FoodsService, OffClient, StatsService, WaterService]
})
export class NutritionModule {}
