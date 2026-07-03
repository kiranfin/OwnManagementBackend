import { IsString, MaxLength } from "class-validator";

export class CreateShoppingListDto {
  @IsString()
  @MaxLength(120)
  name!: string;
}
