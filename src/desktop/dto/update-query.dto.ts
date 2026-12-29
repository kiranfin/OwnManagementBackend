import { Matches } from "class-validator";
import { RELEASE_VERSION_PATTERN } from "../release-version";

export class UpdateQueryDto {
  /** The version of the asking app. */
  @Matches(RELEASE_VERSION_PATTERN, { message: "current_version must look like 1.2.3" })
  current_version!: string;
}
