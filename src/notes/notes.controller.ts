import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateNoteDto } from "./dto/create-note.dto";
import { NoteFiltersDto } from "./dto/note-filters.dto";
import { UpdateNoteDto } from "./dto/update-note.dto";
import { NotesService } from "./notes.service";

@UseGuards(JwtAuthGuard)
@Controller("notes")
export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() filters: NoteFiltersDto) {
    return this.notesService.findAll(user.id, filters);
  }

  @Get(":id")
  findOne(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.notesService.findOne(user.id, id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateNoteDto) {
    return this.notesService.create(user.id, dto);
  }

  @Patch(":id")
  update(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateNoteDto) {
    return this.notesService.update(user.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.notesService.remove(user.id, id);
  }

  @Patch(":id/pin")
  pin(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.notesService.setPinned(user.id, id, true);
  }

  @Patch(":id/unpin")
  unpin(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.notesService.setPinned(user.id, id, false);
  }
}
