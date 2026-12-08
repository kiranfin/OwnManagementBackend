import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../households/access.service";
import { resolveHouseholdId } from "../households/sharing";
import { PrismaService } from "../prisma/prisma.service";
import { SharedEventsService } from "../push/shared-events.service";
import { CreateShoppingItemDto } from "./dto/create-shopping-item.dto";
import { CreateShoppingListDto } from "./dto/create-shopping-list.dto";
import { ReorderShoppingListsDto } from "./dto/reorder-shopping-lists.dto";
import { RestoreShoppingItemsDto } from "./dto/restore-shopping-items.dto";
import { UpdateShoppingItemDto } from "./dto/update-shopping-item.dto";
import { UpdateShoppingListDto } from "./dto/update-shopping-list.dto";
import { itemInclude, listInclude, toItemResponse, toListResponse } from "./shopping.mapper";

/**
 * Shopping lists are the markets of the Einkauf module. Every market is one section with its own items.
 * A market is private to its creator or shared with the household, shared ones are visible to both people.
 */
@Injectable()
export class ShoppingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly events: SharedEventsService
  ) {}

  async findLists(userId: string) {
    const householdId = await this.access.householdIdOf(userId);
    const lists = await this.prisma.shoppingList.findMany({
      include: listInclude,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      where: this.access.listWhere(userId, householdId)
    });

    return lists.map(toListResponse);
  }

  async createList(userId: string, dto: CreateShoppingListDto) {
    const memberOf = await this.access.householdIdOf(userId);
    // New markets are shared while the user is in a household, unless they say otherwise.
    const householdId = resolveHouseholdId({
      actorHouseholdId: memberOf,
      actorId: userId,
      creatorId: userId,
      currentHouseholdId: null,
      shared: dto.shared ?? memberOf !== null
    });
    const last = await this.prisma.shoppingList.aggregate({
      _max: { position: true },
      where: this.access.listWhere(userId, memberOf)
    });

    const list = await this.prisma.shoppingList.create({
      data: {
        color: dto.color,
        householdId,
        name: dto.name.trim(),
        position: (last._max.position ?? -1) + 1,
        userId
      },
      include: listInclude
    });

    return toListResponse(list);
  }

  async findList(userId: string, id: string) {
    return toListResponse(await this.ensureListExists(userId, id));
  }

  async updateList(userId: string, id: string, dto: UpdateShoppingListDto) {
    const existing = await this.ensureListExists(userId, id);

    const data: Prisma.ShoppingListUncheckedUpdateInput = {
      // Items stay in the market when it becomes private, the other person just no longer sees it.
      householdId: resolveHouseholdId({
        actorHouseholdId: await this.access.householdIdOf(userId),
        actorId: userId,
        creatorId: existing.userId,
        currentHouseholdId: existing.householdId,
        shared: dto.shared
      })
    };
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.color !== undefined) data.color = dto.color;

    return toListResponse(await this.prisma.shoppingList.update({ data, include: listInclude, where: { id } }));
  }

  /** The order of shared markets is shared too, so reordering changes it for both people. */
  async reorderLists(userId: string, dto: ReorderShoppingListsDto) {
    const householdId = await this.access.householdIdOf(userId);
    const visible = await this.prisma.shoppingList.findMany({
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
      where: this.access.listWhere(userId, householdId)
    });
    const visibleIds = new Set(visible.map((list) => list.id));
    const ids = [...new Set(dto.ids)].filter((id) => visibleIds.has(id));

    // Markets missing in the request keep their relative order behind the sent ones.
    const rest = visible.map((list) => list.id).filter((id) => !ids.includes(id));

    await this.prisma.$transaction(
      [...ids, ...rest].map((id, position) => this.prisma.shoppingList.update({ data: { position }, where: { id } }))
    );

    return this.findLists(userId);
  }

  async removeList(userId: string, id: string) {
    await this.ensureListExists(userId, id);
    await this.prisma.shoppingList.delete({ where: { id } });

    return { success: true };
  }

  /** Deletes all items of a market, or only the checked ones. */
  async clearItems(userId: string, shoppingListId: string, onlyChecked: boolean) {
    await this.ensureListExists(userId, shoppingListId);

    const result = await this.prisma.shoppingItem.deleteMany({
      where: { shoppingListId, ...(onlyChecked ? { checked: true } : {}) }
    });

    return { deleted: result.count };
  }

  async createItem(userId: string, shoppingListId: string, dto: CreateShoppingItemDto) {
    const list = await this.ensureListExists(userId, shoppingListId);

    const item = await this.prisma.shoppingItem.create({
      data: { ...this.toItemCreateData(dto, userId), shoppingListId },
      include: itemInclude
    });
    this.events.itemAdded({ actorId: userId, householdId: list.householdId, itemName: item.name, listId: list.id, listName: list.name });

    return toItemResponse(item);
  }

  /** Puts items back after "Rückgängig". They get new ids, the order stays as sent. */
  async restoreItems(userId: string, shoppingListId: string, dto: RestoreShoppingItemsDto) {
    await this.ensureListExists(userId, shoppingListId);

    const start = Date.now();
    await this.prisma.shoppingItem.createMany({
      data: dto.items.map((item, index) => ({
        ...this.toItemCreateData(item, userId),
        // Keeps the original order even though all rows are written in the same moment.
        createdAt: new Date(start + index),
        shoppingListId
      }))
    });

    return this.findList(userId, shoppingListId);
  }

  async updateItem(userId: string, id: string, dto: UpdateShoppingItemDto) {
    const existing = await this.ensureItemExists(userId, id);

    if (dto.shoppingListId !== undefined) {
      await this.ensureListExists(userId, dto.shoppingListId);
    }

    const item = await this.prisma.shoppingItem.update({
      data: { ...this.toItemUpdateData(dto), ...this.toCheckedBy(existing.checked, dto.checked, userId) },
      include: itemInclude,
      where: { id }
    });

    return toItemResponse(item);
  }

  async removeItem(userId: string, id: string) {
    await this.ensureItemExists(userId, id);
    await this.prisma.shoppingItem.delete({ where: { id } });

    return { success: true };
  }

  async setItemChecked(userId: string, id: string, checked: boolean) {
    const existing = await this.ensureItemExists(userId, id);

    const item = await this.prisma.shoppingItem.update({
      data: { checked, ...this.toCheckedBy(existing.checked, checked, userId) },
      include: itemInclude,
      where: { id }
    });

    return toItemResponse(item);
  }

  private async ensureListExists(userId: string, id: string) {
    const householdId = await this.access.householdIdOf(userId);
    const list = await this.prisma.shoppingList.findFirst({
      include: listInclude,
      where: { id, ...this.access.listWhere(userId, householdId) }
    });

    if (!list) {
      throw new NotFoundException("Shopping list not found");
    }

    return list;
  }

  private async ensureItemExists(userId: string, id: string) {
    const householdId = await this.access.householdIdOf(userId);
    const item = await this.prisma.shoppingItem.findFirst({
      where: { id, shoppingList: this.access.listWhere(userId, householdId) }
    });

    if (!item) {
      throw new NotFoundException("Shopping item not found");
    }

    return item;
  }

  /**
   * Who checked an item and when. Only changes when the state really flips, so a repeated
   * request (for example from the offline outbox) does not take the check over from the other person.
   */
  private toCheckedBy(wasChecked: boolean, checked: boolean | undefined, userId: string) {
    if (checked === undefined || checked === wasChecked) return {};

    return checked ? { checkedAt: new Date(), checkedById: userId } : { checkedAt: null, checkedById: null };
  }

  private toItemCreateData(dto: CreateShoppingItemDto, userId: string) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException("Name is required");

    const checked = dto.checked ?? false;

    return {
      checked,
      checkedAt: checked ? new Date() : null,
      checkedById: checked ? userId : null,
      createdById: userId,
      marked: dto.marked ?? false,
      name,
      note: dto.note?.trim() || null,
      quantity: dto.quantity?.trim() || null
    };
  }

  private toItemUpdateData(dto: UpdateShoppingItemDto): Prisma.ShoppingItemUncheckedUpdateInput {
    const data: Prisma.ShoppingItemUncheckedUpdateInput = {};

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException("Name is required");
      data.name = name;
    }
    if (dto.quantity !== undefined) data.quantity = dto.quantity?.trim() || null;
    if (dto.note !== undefined) data.note = dto.note?.trim() || null;
    if (dto.checked !== undefined) data.checked = dto.checked;
    if (dto.marked !== undefined) data.marked = dto.marked;
    if (dto.shoppingListId !== undefined) data.shoppingListId = dto.shoppingListId;

    return data;
  }
}
