import { Transform } from "class-transformer";
import { IsString, Length } from "class-validator";
import { INVITE_CODE_LENGTH, normalizeInviteCode } from "../household-code";

export class JoinHouseholdDto {
  /** Invite code, case insensitive. */
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? normalizeInviteCode(value) : value))
  @IsString()
  @Length(INVITE_CODE_LENGTH, INVITE_CODE_LENGTH)
  code!: string;
}
