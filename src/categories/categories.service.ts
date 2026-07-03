import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.category.findMany({
      orderBy: [{ name: "asc" }],
      where: { userId }
    });
  }

  async create(userId: string, dto: CreateCategoryDto) {
    await this.ensureNameIsAvailable(userId, dto.name);

    return this.prisma.category.create({
      data: {
        area: dto.area,
        color: dto.color,
        icon: dto.icon,
        name: dto.name,
        userId
      }
    });
  }

  async update(userId: string, id: string, dto: UpdateCategoryDto) {
    await this.ensureCategoryExists(userId, id);

    if (dto.name) {
      await this.ensureNameIsAvailable(userId, dto.name, id);
    }

    return this.prisma.category.update({
      data: dto,
      where: { id }
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureCategoryExists(userId, id);

    await this.prisma.category.delete({
      where: { id }
    });

    return { success: true };
  }

  async ensureCategoryExists(userId: string, id: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, userId }
    });

    if (!category) {
      throw new NotFoundException("Category not found");
    }

    return category;
  }

  private async ensureNameIsAvailable(userId: string, name: string, currentCategoryId?: string) {
    const category = await this.prisma.category.findFirst({
      where: { name, userId }
    });

    if (category && category.id !== currentCategoryId) {
      throw new ConflictException("Category name already exists");
    }
  }
}
