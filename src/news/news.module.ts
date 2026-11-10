import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { NewsController } from "./news.controller";
import { NewsService } from "./news.service";

@Module({
  controllers: [NewsController],
  imports: [AuthModule],
  providers: [NewsService]
})
export class NewsModule {}
