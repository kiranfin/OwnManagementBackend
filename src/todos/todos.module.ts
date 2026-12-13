import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CategoriesModule } from "../categories/categories.module";
import { TodoSeriesService } from "./todo-series.service";
import { TodoSubtasksService } from "./todo-subtasks.service";
import { TodosController } from "./todos.controller";
import { TodosService } from "./todos.service";

@Module({
  imports: [AuthModule, CategoriesModule],
  controllers: [TodosController],
  providers: [TodoSeriesService, TodoSubtasksService, TodosService]
})
export class TodosModule {}
