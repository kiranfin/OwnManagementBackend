import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { BirthdaysModule } from "./birthdays/birthdays.module";
import { CanteenModule } from "./canteen/canteen.module";
import { CategoriesModule } from "./categories/categories.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { DesktopModule } from "./desktop/desktop.module";
import { ExternalModule } from "./external/external.module";
import { HouseholdModule } from "./household/household.module";
import { HouseholdsModule } from "./households/households.module";
import { LecturesModule } from "./lectures/lectures.module";
import { HealthController } from "./health/health.controller";
import { NewsModule } from "./news/news.module";
import { NotesModule } from "./notes/notes.module";
import { NutritionModule } from "./nutrition/nutrition.module";
import { validateEnv } from "./config/env.validation";
import { PushModule } from "./push/push.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ServerModule } from "./server/server.module";
import { ShoppingModule } from "./shopping/shopping.module";
import { TodosModule } from "./todos/todos.module";
import { TransitModule } from "./transit/transit.module";
import { UniModule } from "./uni/uni.module";
import { WatchlistModule } from "./watchlist/watchlist.module";
import { WeatherModule } from "./weather/weather.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [".env", "../../.env"],
      isGlobal: true,
      validate: validateEnv
    }),
    AuthModule,
    BirthdaysModule,
    CanteenModule,
    CategoriesModule,
    DashboardModule,
    DesktopModule,
    ExternalModule,
    HouseholdModule,
    HouseholdsModule,
    LecturesModule,
    NewsModule,
    NotesModule,
    NutritionModule,
    PrismaModule,
    PushModule,
    ServerModule,
    ShoppingModule,
    TodosModule,
    TransitModule,
    UniModule,
    WatchlistModule,
    WeatherModule
  ],
  controllers: [HealthController]
})
export class AppModule {}
