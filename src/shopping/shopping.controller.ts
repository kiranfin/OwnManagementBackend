import { Body, Controller, Delete, Get, Param, ParseBoolPipe, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateShoppingItemDto } from "./dto/create-shopping-item.dto";
import { CreateShoppingListDto } from "./dto/create-shopping-list.dto";
import { ReorderShoppingListsDto } from "./dto/reorder-shopping-lists.dto";
import { RestoreShoppingItemsDto } from "./dto/restore-shopping-items.dto";
import { UpdateShoppingItemDto } from "./dto/update-shopping-item.dto";
import { UpdateShoppingListDto } from "./dto/update-shopping-list.dto";
import { ShoppingService } from "./shopping.service";

@UseGuards(JwtAuthGuard)
@Controller()
export class ShoppingController {
  constructor(private readonly shoppingService: ShoppingService) {}

  @Get("shopping-lists")
  findLists(@CurrentUser() user: AuthenticatedUser) {
    return this.shoppingService.findLists(user.id);
  }

  @Post("shopping-lists")
  createList(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateShoppingListDto) {
    return this.shoppingService.createList(user.id, dto);
  }

  /** New order of the markets. Returns all markets with their items. */
  @Put("shopping-lists/order")
  reorderLists(@CurrentUser() user: AuthenticatedUser, @Body() dto: ReorderShoppingListsDto) {
    return this.shoppingService.reorderLists(user.id, dto);
  }

  @Get("shopping-lists/:id")
  findList(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.shoppingService.findList(user.id, id);
  }

  @Patch("shopping-lists/:id")
  updateList(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateShoppingListDto) {
    return this.shoppingService.updateList(user.id, id, dto);
  }

  @Delete("shopping-lists/:id")
  removeList(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.shoppingService.removeList(user.id, id);
  }

  @Post("shopping-lists/:id/items")
  createItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: CreateShoppingItemDto) {
    return this.shoppingService.createItem(user.id, id, dto);
  }

  /** Empties a market. With ?checked=true only the checked items are deleted. */
  @Delete("shopping-lists/:id/items")
  clearItems(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Query("checked", new ParseBoolPipe({ optional: true })) checked?: boolean
  ) {
    return this.shoppingService.clearItems(user.id, id, checked === true);
  }

  @Post("shopping-lists/:id/items/restore")
  restoreItems(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: RestoreShoppingItemsDto) {
    return this.shoppingService.restoreItems(user.id, id, dto);
  }

  @Patch("shopping-items/:id")
  updateItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateShoppingItemDto) {
    return this.shoppingService.updateItem(user.id, id, dto);
  }

  @Delete("shopping-items/:id")
  removeItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.shoppingService.removeItem(user.id, id);
  }

  @Patch("shopping-items/:id/check")
  checkItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.shoppingService.setItemChecked(user.id, id, true);
  }

  @Patch("shopping-items/:id/uncheck")
  uncheckItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.shoppingService.setItemChecked(user.id, id, false);
  }
}
