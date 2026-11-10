import { Type } from "class-transformer";
import { IsInt, Matches, Min } from "class-validator";

export class CanteenMenuQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId!: number;

  /** "YYYY-MM-DD". For /canteen/upcoming this is the first day to look at. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;
}
