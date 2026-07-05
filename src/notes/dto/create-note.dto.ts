import { IsArray, IsBoolean, IsOptional, IsString, MaxLength } from "class-validator";

export class CreateNoteDto {
  @IsString()
  @MaxLength(160)
  title!: string;

  @IsString()
  @MaxLength(50000)
  content!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(48, { each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}
