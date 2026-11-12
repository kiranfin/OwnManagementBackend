import { MediaType } from "@prisma/client";
import { IsEnum, IsOptional } from "class-validator";

export class ImportWatchItemsDto {
  /** Type for every imported entry that has none of its own (Notion exports carry no type). */
  @IsOptional()
  @IsEnum(MediaType)
  mediaType?: MediaType;
}
