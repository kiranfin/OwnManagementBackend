import { BadRequestException, ForbiddenException } from "@nestjs/common";

type ShareChange = {
  /** Who created the entry. Only they may make a shared entry private again. */
  creatorId: string;
  currentHouseholdId: string | null;
  actorId: string;
  actorHouseholdId: string | null;
  /** The requested `shared` flag, undefined when the request does not touch it. */
  shared: boolean | undefined;
};

/** Returns the household id an entry should have after a request that may switch it between private and shared. */
export function resolveHouseholdId(change: ShareChange): string | null {
  if (change.shared === undefined) return change.currentHouseholdId;

  if (change.shared) {
    if (!change.actorHouseholdId) {
      throw new BadRequestException("Du bist in keinem Haushalt");
    }

    return change.actorHouseholdId;
  }

  if (change.currentHouseholdId && change.creatorId !== change.actorId) {
    throw new ForbiddenException("Nur wer es angelegt hat, kann es privat machen");
  }

  return null;
}
