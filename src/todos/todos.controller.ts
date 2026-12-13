import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { TodosService } from "./todos.service";
import { CreateTodoDto } from "./dto/create-todo.dto";
import { CreateSubtaskDto, DeleteTodoQueryDto, ReorderSubtasksDto, UpdateSubtaskDto } from "./dto/subtask.dto";
import { TodoFiltersDto } from "./dto/todo-filters.dto";
import { UpdateTodoDto } from "./dto/update-todo.dto";
import { TodoSeriesService } from "./todo-series.service";
import { TodoSubtasksService } from "./todo-subtasks.service";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";

@UseGuards(JwtAuthGuard)
@Controller("todos")
export class TodosController {
  constructor(
    private readonly todosService: TodosService,
    private readonly seriesService: TodoSeriesService,
    private readonly subtasksService: TodoSubtasksService
  ) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() filters: TodoFiltersDto) {
    return this.todosService.findAll(user.id, filters);
  }

  @Get(":id")
  findOne(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.todosService.findOne(user.id, id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTodoDto) {
    return this.todosService.create(user.id, dto);
  }

  @Patch("subtasks/:id")
  updateSubtask(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateSubtaskDto) {
    return this.subtasksService.update(user.id, id, dto);
  }

  @Delete("subtasks/:id")
  removeSubtask(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.subtasksService.remove(user.id, id);
  }

  @Patch(":id")
  update(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateTodoDto) {
    return this.todosService.update(user.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Query() query: DeleteTodoQueryDto) {
    return this.todosService.remove(user.id, id, query.series === "true");
  }

  @Patch(":id/complete")
  complete(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.seriesService.complete(user.id, id);
  }

  @Patch(":id/reopen")
  reopen(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.seriesService.reopen(user.id, id);
  }

  @Patch(":id/skip")
  skip(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.seriesService.skip(user.id, id);
  }

  @Post(":id/subtasks")
  createSubtask(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: CreateSubtaskDto) {
    return this.subtasksService.create(user.id, id, dto);
  }

  @Put(":id/subtasks/order")
  reorderSubtasks(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: ReorderSubtasksDto) {
    return this.subtasksService.reorder(user.id, id, dto);
  }
}
