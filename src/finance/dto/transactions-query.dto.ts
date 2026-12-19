import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";

export class TransactionsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  @IsIn(["newer", "older"])
  direction?: "newer" | "older";

  /** Search text, matched against counterpart and purpose. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
