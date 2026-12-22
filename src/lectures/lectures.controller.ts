import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PinStudyLectureDto } from "./dto/pin-study-lecture.dto";
import { SaveStudyConnectionDto } from "./dto/save-study-connection.dto";
import { UpdateStudySubjectDto } from "./dto/update-study-subject.dto";
import { LecturesService } from "./lectures.service";
import { StudyConnectionService } from "./study-connection.service";
import { StudySyncService } from "./study-sync.service";

@UseGuards(JwtAuthGuard)
@Controller("lectures")
export class LecturesController {
  constructor(
    private readonly lectures: LecturesService,
    private readonly connections: StudyConnectionService,
    private readonly syncing: StudySyncService
  ) {}

  @Get()
  getView(@CurrentUser() user: AuthenticatedUser) {
    return this.lectures.view(user.id);
  }

  @Post("sync")
  async sync(@CurrentUser() user: AuthenticatedUser) {
    await this.syncing.sync(user.id);
    return this.lectures.view(user.id);
  }

  @Put("connection")
  async connect(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveStudyConnectionDto) {
    await this.connections.connect(user.id, dto);
    return this.lectures.view(user.id);
  }

  @Delete("connection")
  async disconnect(@CurrentUser() user: AuthenticatedUser) {
    await this.connections.disconnect(user.id);
    return this.lectures.view(user.id);
  }

  @Patch("subjects/:id")
  updateSubject(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateStudySubjectDto) {
    return this.lectures.updateSubject(user.id, id, dto);
  }

  @Get("subjects/:id/dates")
  getDates(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.lectures.dates(user.id, id);
  }

  @Patch("items/:id/pin")
  pin(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: PinStudyLectureDto) {
    return this.lectures.pin(user.id, id, dto);
  }
}
