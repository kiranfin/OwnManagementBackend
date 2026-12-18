import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { HouseholdRole, Prisma } from "@prisma/client";
import type { AppEnv } from "../config/env.validation";
import { avatarUrlOf, displayNameOf, personSelect } from "../common/person";
import { PrismaService } from "../prisma/prisma.service";
import { SharedEventsService } from "../push/shared-events.service";
import { AttemptLimiter } from "./attempt-limiter";
import {
  buildInviteLink,
  generateInviteCode,
  hashInviteCode,
  isValidInviteCode,
  normalizeInviteCode
} from "./household-code";
import { MAX_HOUSEHOLD_MEMBERS } from "./household.constants";
import { detachMember } from "./household-membership";

const INVITE_VALID_MS = 48 * 60 * 60 * 1000;
const INVITE_ATTEMPT_LIMIT = 10;
const INVITE_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

const INVALID_CODE_MESSAGE = "Code ungültig oder abgelaufen";
const ALREADY_MEMBER_MESSAGE = "Du bist schon in einem Haushalt";
const NOT_MEMBER_MESSAGE = "Du bist in keinem Haushalt";

const householdInclude = {
  members: { include: { user: { select: personSelect } }, orderBy: { joinedAt: "asc" } }
} satisfies Prisma.HouseholdInclude;

type HouseholdWithMembers = Prisma.HouseholdGetPayload<{ include: typeof householdInclude }>;

/** Household groups, invites and membership. Access scoping for routines and markets is in `AccessService`. */
@Injectable()
export class HouseholdsService {
  private readonly inviteLimiter = new AttemptLimiter(INVITE_ATTEMPT_LIMIT, INVITE_ATTEMPT_WINDOW_MS);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: SharedEventsService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  /** The household of the user with its members, or null. */
  async getMine(userId: string) {
    const member = await this.prisma.householdMember.findUnique({
      include: { household: { include: householdInclude } },
      where: { userId }
    });

    return member ? this.toResponse(member.household) : null;
  }

  /** Creates a code for the user's household and creates the household first when there is none. */
  async createInvite(userId: string) {
    const householdId = await this.findOrCreateHouseholdId(userId);
    const memberCount = await this.prisma.householdMember.count({ where: { householdId } });

    if (memberCount >= MAX_HOUSEHOLD_MEMBERS) {
      throw new ConflictException("Dein Haushalt ist schon voll");
    }

    const code = generateInviteCode();
    const expiresAt = new Date(Date.now() + INVITE_VALID_MS);

    await this.prisma.$transaction([
      // Only the newest code works, an old one in a chat history must not stay valid.
      this.prisma.householdInvite.deleteMany({ where: { householdId, usedAt: null } }),
      this.prisma.householdInvite.create({
        data: { codeHash: hashInviteCode(code), createdById: userId, expiresAt, householdId }
      })
    ]);

    return { code, expiresAt, link: buildInviteLink(code, this.config.get("PUBLIC_BASE_URL", { infer: true })) };
  }

  /** Shows who invited, so the person can check the code before joining. */
  async previewInvite(userId: string, rawCode: string) {
    this.inviteLimiter.consume(userId);
    const invite = await this.findOpenInvite(this.prisma, rawCode);

    const inviter = await this.prisma.user.findUnique({ select: personSelect, where: { id: invite.createdById } });

    return { expiresAt: invite.expiresAt, inviterName: inviter ? displayNameOf(inviter) : "Jemand" };
  }

  async join(userId: string, rawCode: string) {
    this.inviteLimiter.consume(userId);

    await this.prisma.$transaction(async (tx) => {
      const invite = await this.findOpenInvite(tx, rawCode);

      if (await tx.householdMember.findUnique({ where: { userId } })) {
        throw new BadRequestException(ALREADY_MEMBER_MESSAGE);
      }

      if ((await tx.householdMember.count({ where: { householdId: invite.householdId } })) >= MAX_HOUSEHOLD_MEMBERS) {
        throw new ConflictException("Dieser Haushalt ist schon voll");
      }

      // Claims the code atomically, so two people using it at the same moment cannot both join.
      const claimed = await tx.householdInvite.updateMany({
        data: { usedAt: new Date(), usedById: userId },
        where: { id: invite.id, usedAt: null }
      });

      if (claimed.count !== 1) throw new NotFoundException(INVALID_CODE_MESSAGE);

      await tx.householdMember.create({
        data: { householdId: invite.householdId, role: HouseholdRole.MEMBER, userId }
      });
    });

    const household = await this.getMine(userId);
    if (household) this.events.memberJoined(household.id, userId);

    return household;
  }

  async leave(userId: string) {
    const member = await this.prisma.householdMember.findUnique({ where: { userId } });

    if (!member) throw new BadRequestException(NOT_MEMBER_MESSAGE);

    await this.prisma.$transaction((tx) => detachMember(tx, member));
    this.events.memberLeft(member.householdId, userId);

    return { success: true };
  }

  async removeMember(ownerId: string, memberUserId: string) {
    const owner = await this.prisma.householdMember.findUnique({ where: { userId: ownerId } });

    if (!owner) throw new BadRequestException(NOT_MEMBER_MESSAGE);
    if (owner.role !== HouseholdRole.OWNER) {
      throw new ForbiddenException("Nur der Besitzer kann Mitglieder entfernen");
    }
    if (memberUserId === ownerId) {
      throw new BadRequestException("Zum Verlassen nutze die Funktion Haushalt verlassen");
    }

    const target = await this.prisma.householdMember.findFirst({
      where: { householdId: owner.householdId, userId: memberUserId }
    });

    if (!target) throw new NotFoundException("Mitglied nicht gefunden");

    await this.prisma.$transaction((tx) => detachMember(tx, target));

    return { success: true };
  }

  private async findOrCreateHouseholdId(userId: string): Promise<string> {
    const member = await this.prisma.householdMember.findUnique({ where: { userId } });

    if (member) return member.householdId;

    const household = await this.prisma.household.create({
      data: { members: { create: { role: HouseholdRole.OWNER, userId } } }
    });

    return household.id;
  }

  private async findOpenInvite(client: Prisma.TransactionClient | PrismaService, rawCode: string) {
    const code = normalizeInviteCode(rawCode);
    const invite = isValidInviteCode(code)
      ? await client.householdInvite.findUnique({ where: { codeHash: hashInviteCode(code) } })
      : null;

    if (!invite || invite.usedAt || invite.expiresAt <= new Date()) {
      throw new NotFoundException(INVALID_CODE_MESSAGE);
    }

    return invite;
  }

  private toResponse(household: HouseholdWithMembers) {
    return {
      id: household.id,
      members: household.members.map((member) => ({
        avatarUrl: avatarUrlOf(member.userId, member.user.avatar),
        displayName: displayNameOf(member.user),
        email: member.user.email,
        id: member.userId,
        role: member.role
      }))
    };
  }
}
