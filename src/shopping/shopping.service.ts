import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateShoppingItemDto } from "./dto/create-shopping-item.dto";
import { CreateShoppingListDto } from "./dto/create-shopping-list.dto";
import { ReorderShoppingListsDto } from "./dto/reorder-shopping-lists.dto";
import { RestoreShoppingItemsDto } from "./dto/restore-shopping-items.dto";
import { UpdateShoppingItemDto } from "./dto/update-shopping-item.dto";
import { UpdateShoppingListDto } from "./dto/update-shopping-list.dto";

/** Items in the order they were written down. The app sorts marked and checked ones itself. */
const itemOrder: Prisma.ShoppingItemOrderByWithRelationInput[] = [{ createdAt: "asc" }, { id: "asc" }];

/**
 * Shopping lists are the markets of the Einkauf module. Every market is one section with its own items.
 */
@Injectable()
export class ShoppingService {
  constructor(private readonly prisma: PrismaService) {}

  findLists(userId: string) {
    return this.prisma.shoppingList.findMany({
      include: { items: { orderBy: itemOrder } },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      where: { userId }
    });
  }

  async createList(userId: string, dto: CreateShoppingListDto) {
    const last = await this.prisma.shoppingList.aggregate({ _max: { position: true }, where: { userId } });

    return this.prisma.shoppingList.create({
      data: {
        color: dto.color,
        name: dto.name.trim(),
        position: (last._max.position ?? -1) + 1,
        userId
      },
      include: { items: { orderBy: itemOrder } }
    });
  }

  findList(userId: string, id: string) {
    return this.ensureListExists(userId, id);
  }

  async updateList(userId: string, id: string, dto: UpdateShoppingListDto) {
    await this.ensureListExists(userId, id);

    const data: Prisma.ShoppingListUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.color !== undefined) data.color = dto.color;

    return this.prisma.shoppingList.update({
      data,
      include: { items: { orderBy: itemOrder } },
      where: { id }
    });
  }

  async reorderLists(userId: string, dto: ReorderShoppingListsDto) {
    const owned = await this.prisma.shoppingList.findMany({ select: { id: true }, where: { userId } });
    const ownedIds = new Set(owned.map((list) => list.id));
    const ids = [...new Set(dto.ids)].filter((id) => ownedIds.has(id));

    // Markets missing in the request keep their relative order behind the sent ones.
    const rest = owned.map((list) => list.id).filter((id) => !ids.includes(id));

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
    await this.ensureListExists(userId, shoppingListId);

    return this.prisma.shoppingItem.create({
      data: { ...this.toItemCreateData(dto), shoppingListId }
    });
  }

  /** Puts items back after "Rückgängig". They get new ids, the order stays as sent. */
  async restoreItems(userId: string, shoppingListId: string, dto: RestoreShoppingItemsDto) {
    await this.ensureListExists(userId, shoppingListId);

    const start = Date.now();
    await this.prisma.shoppingItem.createMany({
      data: dto.items.map((item, index) => ({
        ...this.toItemCreateData(item),
        // Keeps the original order even though all rows are written in the same moment.
        createdAt: new Date(start + index),
        shoppingListId
      }))
    });

    return this.ensureListExists(userId, shoppingListId);
  }

  async updateItem(userId: string, id: string, dto: UpdateShoppingItemDto) {
    await this.ensureItemExists(userId, id);

    if (dto.shoppingListId !== undefined) {
      await this.ensureListExists(userId, dto.shoppingListId);
    }

    return this.prisma.shoppingItem.update({
      data: this.toItemUpdateData(dto),
      where: { id }
    });
  }

  async removeItem(userId: string, id: string) {
    await this.ensureItemExists(userId, id);
    await this.prisma.shoppingItem.delete({ where: { id } });

    return { success: true };
  }

  async setItemChecked(userId: string, id: string, checked: boolean) {
    await this.ensureItemExists(userId, id);

    return this.prisma.shoppingItem.update({
      data: { checked },
      where: { id }
    });
  }

  private async ensureListExists(userId: string, id: string) {
    const list = await this.prisma.shoppingList.findFirst({
      include: { items: { orderBy: itemOrder } },
      where: { id, userId }
    });

    if (!list) {
      throw new NotFoundException("Shopping list not found");
    }

    return list;
  }

  private async ensureItemExists(userId: string, id: string) {
    const item = await this.prisma.shoppingItem.findFirst({
      where: { id, shoppingList: { userId } }
    });

    if (!item) {
      throw new NotFoundException("Shopping item not found");
    }

    return item;
  }

  private toItemCreateData(dto: CreateShoppingItemDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException("Name is required");

    return {
      checked: dto.checked ?? false,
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
