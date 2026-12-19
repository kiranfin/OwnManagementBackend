import { ArrayMaxSize, IsArray, IsString } from "class-validator";

export class VisibleAccountsDto {
  /** Ids of the accounts to show. Every other account of the connection is hidden. */
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  visibleIds!: string[];
}
