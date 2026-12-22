import { Transform } from "class-transformer";
import { IsString, Matches, MaxLength } from "class-validator";

const MAX_URL_LENGTH = 500;
const MAX_KEY_LENGTH = 200;
/** Printable ASCII without spaces, anything else cannot go into a header. */
const KEY_PATTERN = /^[\x21-\x7e]+$/;

export class SaveStudyConnectionDto {
  @IsString()
  @MaxLength(MAX_URL_LENGTH)
  url!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @Matches(KEY_PATTERN, { message: "Bitte gib den Schlüssel ohne Leerzeichen ein" })
  @MaxLength(MAX_KEY_LENGTH)
  key!: string;
}
