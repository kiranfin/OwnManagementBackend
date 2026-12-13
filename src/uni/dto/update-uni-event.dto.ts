import { IsBoolean, IsIn, IsOptional } from "class-validator";

export class UpdateUniEventDto {
  /** Promotes an ILIAS date (an exam candidate) to an exam. */
  @IsOptional()
  @IsIn(["EXAM"])
  kind?: "EXAM";

  @IsOptional()
  @IsBoolean()
  dismissed?: boolean;
}
