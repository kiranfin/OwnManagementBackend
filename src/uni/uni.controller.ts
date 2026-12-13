import { Body, Controller, Delete, Get, Param, ParseEnumPipe, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { UniFeedSource } from "@prisma/client";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { AssignIliasLinksDto } from "./dto/assign-ilias-links.dto";
import { CreateUniCourseDto } from "./dto/create-uni-course.dto";
import { CreateUniExamDto } from "./dto/create-uni-exam.dto";
import { EventsQueryDto } from "./dto/events-query.dto";
import { MergeUniCourseDto } from "./dto/merge-uni-course.dto";
import { SaveUniFeedDto } from "./dto/save-uni-feed.dto";
import { UpdateUniCourseDto } from "./dto/update-uni-course.dto";
import { UpdateUniEventDto } from "./dto/update-uni-event.dto";
import { UpdateUniSettingsDto } from "./dto/update-uni-settings.dto";
import { UniCoursesService } from "./uni-courses.service";
import { UniEventsService } from "./uni-events.service";
import { UniFeedsService } from "./uni-feeds.service";
import { UniLinksService } from "./uni-links.service";
import { UniSettingsService } from "./uni-settings.service";
import { UniTodayService } from "./uni-today.service";

const sourcePipe = new ParseEnumPipe(UniFeedSource);

@UseGuards(JwtAuthGuard)
@Controller("uni")
export class UniController {
  constructor(
    private readonly feeds: UniFeedsService,
    private readonly settings: UniSettingsService,
    private readonly courses: UniCoursesService,
    private readonly events: UniEventsService,
    private readonly links: UniLinksService,
    private readonly today: UniTodayService
  ) {}

  @Get("feeds")
  listFeeds(@CurrentUser() user: AuthenticatedUser) {
    return this.feeds.list(user.id);
  }

  @Put("feeds/:source")
  saveFeed(@CurrentUser() user: AuthenticatedUser, @Param("source", sourcePipe) source: UniFeedSource, @Body() dto: SaveUniFeedDto) {
    return this.feeds.save(user.id, source, dto.url);
  }

  @Delete("feeds/:source")
  removeFeed(@CurrentUser() user: AuthenticatedUser, @Param("source", sourcePipe) source: UniFeedSource) {
    return this.feeds.remove(user.id, source);
  }

  @Post("sync")
  syncNow(@CurrentUser() user: AuthenticatedUser) {
    return this.feeds.syncNow(user.id);
  }

  @Get("settings")
  getSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.settings.get(user.id);
  }

  @Patch("settings")
  updateSettings(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateUniSettingsDto) {
    return this.settings.update(user.id, dto);
  }

  @Get("courses")
  listCourses(@CurrentUser() user: AuthenticatedUser) {
    return this.courses.list(user.id);
  }

  @Post("courses")
  createCourse(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUniCourseDto) {
    return this.courses.create(user.id, dto);
  }

  @Delete("courses/:id")
  removeCourse(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.courses.remove(user.id, id);
  }

  @Patch("courses/:id")
  updateCourse(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateUniCourseDto) {
    return this.courses.update(user.id, id, dto);
  }

  @Post("courses/:id/exams")
  addExam(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: CreateUniExamDto) {
    return this.courses.addExam(user.id, id, dto);
  }

  @Post("courses/:id/merge")
  mergeCourse(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: MergeUniCourseDto) {
    return this.courses.merge(user.id, id, dto);
  }

  @Get("events")
  listEvents(@CurrentUser() user: AuthenticatedUser, @Query() query: EventsQueryDto) {
    return this.events.range(user.id, query);
  }

  @Patch("events/:id")
  updateEvent(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateUniEventDto) {
    return this.events.update(user.id, id, dto);
  }

  @Get("ilias-links")
  listLinks(@CurrentUser() user: AuthenticatedUser) {
    return this.links.list(user.id);
  }

  @Put("ilias-links")
  assignLinks(@CurrentUser() user: AuthenticatedUser, @Body() dto: AssignIliasLinksDto) {
    return this.links.assign(user.id, dto);
  }

  @Get("today")
  getToday(@CurrentUser() user: AuthenticatedUser) {
    return this.today.get(user.id);
  }
}
