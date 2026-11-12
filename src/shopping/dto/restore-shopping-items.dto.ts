import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, ValidateNested } from "class-validator";
import { CreateShoppingItemDto } from "./create-shopping-item.dto";

/** Items to put back into a market, used by "Rückgängig" after clearing or deleting. */
export class RestoreShoppingItemsDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CreateShoppingItemDto)
  items!: CreateShoppingItemDto[];
}
