import { Prisma } from "@prisma/client";

/** Fields needed to show a person in responses. The email is only used for the name fallback. */
export const personSelect = { avatar: { select: { updatedAt: true } }, displayName: true, email: true, id: true } satisfies Prisma.UserSelect;

export type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

/** Public shape of a person in API responses. `avatarUrl` is a path on this backend, null without a profile picture. */
export type PersonRef = { avatarUrl: string | null; id: string; displayName: string };

/** Display name, or the part of the email before the "@" when the user never set one. */
export function displayNameOf(user: { displayName: string | null; email: string }): string {
  const name = user.displayName?.trim();

  return name ? name : user.email.split("@")[0];
}

/**
 * Path of the profile picture of a user, or null without one. The time of the last change is part of the path, so the app
 * loads a new picture instead of a cached one (the picture itself is cached for a day).
 */
export function avatarUrlOf(userId: string, avatar: { updatedAt: Date } | null | undefined): string | null {
  return avatar ? `/users/${userId}/avatar?v=${avatar.updatedAt.getTime()}` : null;
}

export function toPersonRef(user: PersonRow | null): PersonRef | null {
  return user ? { avatarUrl: avatarUrlOf(user.id, user.avatar), displayName: displayNameOf(user), id: user.id } : null;
}
