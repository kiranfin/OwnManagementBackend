import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Max, Min } from "class-validator";

export const COMPLETIONS_DEFAULT_LIMIT = 20;

export class ListCompletionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  /** Id of the last completion of the previous page. */
  @IsOptional()
  @IsString()
  cursor?: string;
}
