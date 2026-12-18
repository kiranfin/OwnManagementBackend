import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

const AVATAR_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

/** Profile pictures: stored in the database, readable by the user and the members of the same household. */
@Injectable()
export class AvatarService {
  constructor(private readonly prisma: PrismaService) {}

  async set(userId: string, file: { buffer: Buffer; mimetype: string }) {
    if (!AVATAR_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException("Das Profilbild muss ein Bild sein (JPEG, PNG oder WebP)");
    }

    // Prisma wants a plain ArrayBuffer backed Uint8Array, not a Node Buffer.
    const data = new Uint8Array(file.buffer);

    await this.prisma.userAvatar.upsert({
      create: { data, mimeType: file.mimetype, userId },
      update: { data, mimeType: file.mimetype },
      where: { userId }
    });
  }

  async remove(userId: string) {
    await this.prisma.userAvatar.deleteMany({ where: { userId } });
  }

  /** The picture of `ownerId` for `viewerId`. Everyone who may not see it (or when there is none) gets the same 404. */
  async read(viewerId: string, ownerId: string) {
    if (!(await this.mayView(viewerId, ownerId))) throw new NotFoundException("Avatar not found");

    const avatar = await this.prisma.userAvatar.findUnique({ where: { userId: ownerId } });
    if (!avatar) throw new NotFoundException("Avatar not found");

    return avatar;
  }

  private async mayView(viewerId: string, ownerId: string) {
    if (viewerId === ownerId) return true;

    const [viewer, owner] = await Promise.all([
      this.prisma.householdMember.findUnique({ select: { householdId: true }, where: { userId: viewerId } }),
      this.prisma.householdMember.findUnique({ select: { householdId: true }, where: { userId: ownerId } })
    ]);

    return Boolean(viewer && owner && viewer.householdId === owner.householdId);
  }
}
