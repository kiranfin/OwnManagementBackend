import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateShoppingItemDto } from "./dto/create-shopping-item.dto";
import { CreateShoppingListDto } from "./dto/create-shopping-list.dto";
import { UpdateShoppingItemDto } from "./dto/update-shopping-item.dto";
import { UpdateShoppingListDto } from "./dto/update-shopping-list.dto";

@Injectable()
export class ShoppingService {
  constructor(private readonly prisma: PrismaService) {}

  findLists(userId: string) {
    return this.prisma.shoppingList.findMany({
      include: {
        items: {
          orderBy: [{ checked: "asc" }, { createdAt: "asc" }]
        }
      },
      orderBy: [{ updatedAt: "desc" }],
      where: { userId }
    });
  }

  createList(userId: string, dto: CreateShoppingListDto) {
    return this.prisma.shoppingList.create({
      data: {
        name: dto.name,
        userId
      },
      include: { items: true }
    });
  }

  async findList(userId: string, id: string) {
    return this.ensureListExists(userId, id);
  }

  async updateList(userId: string, id: string, dto: UpdateShoppingListDto) {
    await this.ensureListExists(userId, id);

    return this.prisma.shoppingList.update({
      data: dto,
      include: {
        items: {
          orderBy: [{ checked: "asc" }, { createdAt: "asc" }]
        }
      },
      where: { id }
    });
  }

  async removeList(userId: string, id: string) {
    await this.ensureListExists(userId, id);

    await this.prisma.shoppingList.delete({
      where: { id }
    });

    return { success: true };
  }

  async createItem(userId: string, shoppingListId: string, dto: CreateShoppingItemDto) {
    await this.ensureListExists(userId, shoppingListId);

    return this.prisma.shoppingItem.create({
      data: {
        checked: dto.checked,
        name: dto.name,
        quantity: dto.quantity,
        shoppingListId
      }
    });
  }

  async updateItem(userId: string, id: string, dto: UpdateShoppingItemDto) {
    await this.ensureItemExists(userId, id);

    return this.prisma.shoppingItem.update({
      data: this.toItemUpdateData(dto),
      where: { id }
    });
  }

  async removeItem(userId: string, id: string) {
    await this.ensureItemExists(userId, id);

    await this.prisma.shoppingItem.delete({
      where: { id }
    });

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
      include: {
        items: {
          orderBy: [{ checked: "asc" }, { createdAt: "asc" }]
        }
      },
      where: { id, userId }
    });

    if (!list) {
      throw new NotFoundException("Shopping list not found");
    }

    return list;
  }

  private async ensureItemExists(userId: string, id: string) {
    const item = await this.prisma.shoppingItem.findFirst({
      include: {
        shoppingList: true
      },
      where: {
        id,
        shoppingList: { userId }
      }
    });

    if (!item) {
      throw new NotFoundException("Shopping item not found");
    }

    return item;
  }

  private toItemUpdateData(dto: UpdateShoppingItemDto): Prisma.ShoppingItemUpdateInput {
    const data: Prisma.ShoppingItemUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name;
    if (dto.quantity !== undefined) data.quantity = dto.quantity;
    if (dto.checked !== undefined) data.checked = dto.checked;

    return data;
  }
}
