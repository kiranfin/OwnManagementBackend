import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsOptional, IsString, Matches } from "class-validator";

const MAX_OBJECTS_PER_CALL = 200;

export class AssignIliasLinksDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_OBJECTS_PER_CALL)
  @IsString({ each: true })
  @Matches(/^[a-z]+:\d+$/, { each: true })
  objectKeys!: string[];

  /** The course the objects belong to, `null` to take them out of their course. */
  @IsOptional()
  @IsString()
  courseId?: string | null;

  @IsOptional()
  @IsBoolean()
  ignored?: boolean;
}
