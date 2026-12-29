import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { BasicFoodsSeed } from "./basic-foods.seed";
import { BodyController } from "./body.controller";
import { BodyService } from "./body.service";
import { BrushingController } from "./brushing/brushing.controller";
import { BrushingService } from "./brushing/brushing.service";
import { CombosController } from "./combos.controller";
import { CombosService } from "./combos.service";
import { CustomFoodsService } from "./custom-foods.service";
import { DiaryController } from "./diary.controller";
import { DiaryService } from "./diary.service";
import { FoodsController } from "./foods.controller";
import { FoodsService } from "./foods.service";
import { OffClient } from "./off.client";
import { SleepController } from "./sleep/sleep.controller";
import { SleepService } from "./sleep/sleep.service";
import { StatsService } from "./stats.service";
import { WaterService } from "./water.service";

/** Health module (calories, water, weight, goals, steps, sleep, toothbrushing). Named nutrition because `/api/health` is the health check. */
@Module({
  imports: [AuthModule],
  controllers: [BodyController, BrushingController, CombosController, DiaryController, FoodsController, SleepController],
  providers: [BasicFoodsSeed, BodyService, BrushingService, CombosService, CustomFoodsService, DiaryService, FoodsService, OffClient, SleepService, StatsService, WaterService]
})
export class NutritionModule {}
