import { Prisma } from "@prisma/client";

/** Fields needed to show a person in responses. The email is only used for the name fallback. */
export const personSelect = { displayName: true, email: true, id: true } satisfies Prisma.UserSelect;

export type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

/** Public shape of a person in API responses. */
export type PersonRef = { id: string; displayName: string };

/** Display name, or the part of the email before the "@" when the user never set one. */
export function displayNameOf(user: { displayName: string | null; email: string }): string {
  const name = user.displayName?.trim();

  return name ? name : user.email.split("@")[0];
}

export function toPersonRef(user: PersonRow | null): PersonRef | null {
  return user ? { displayName: displayNameOf(user), id: user.id } : null;
}
