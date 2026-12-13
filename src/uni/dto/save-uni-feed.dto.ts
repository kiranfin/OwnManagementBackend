import { IsString, MaxLength } from "class-validator";

export class SaveUniFeedDto {
  @IsString()
  @MaxLength(4000)
  url!: string;
}
