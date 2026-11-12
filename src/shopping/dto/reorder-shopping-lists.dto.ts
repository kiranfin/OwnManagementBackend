import { ArrayMaxSize, IsArray, IsString } from "class-validator";

export class ReorderShoppingListsDto {
  /** All market ids of the user in the new order. */
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  ids!: string[];
}
