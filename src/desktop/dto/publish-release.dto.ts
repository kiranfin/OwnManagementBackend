import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from "class-validator";
import { RELEASE_VERSION_PATTERN } from "../release-version";

/** The text fields of the multipart upload next to the installer (`file`). */
export class PublishReleaseDto {
  @Matches(RELEASE_VERSION_PATTERN, { message: "version must look like 1.2.3" })
  version!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  signature!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string;
}
