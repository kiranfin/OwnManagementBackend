import { Type } from "class-transformer";
import { IsInt, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";

/** A player, clan or war tag without `#`. */
const COC_TAG = /^[A-Za-z0-9]{3,16}$/;
/** Organisation and club number of myTischtennis. No dots, so a part can never climb out of the path. */
const TT_PART = /^[A-Za-z0-9_-]{1,40}$/;

export class CocTagParams {
  @Matches(COC_TAG, { message: "Der Tag ist ungültig." })
  tag!: string;
}

export class ClubParams {
  @Matches(TT_PART)
  organization!: string;

  @Matches(TT_PART)
  clubNumber!: string;
}

export class ScheduleQueryDto {
  @Matches(/^[A-Za-z0-9_/-]{1,20}$/)
  season!: string;
}

export class ClubSearchQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  q!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  page!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pagesize!: number;
}
