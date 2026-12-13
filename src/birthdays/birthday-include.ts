import { Prisma } from "@prisma/client";

/** A birthday is always answered with its gift ideas in list order. */
export const birthdayInclude = {
  giftIdeas: { orderBy: { position: "asc" } }
} satisfies Prisma.BirthdayInclude;

/** A person never has more gift ideas than a sheet can show. */
export const MAX_GIFT_IDEAS_PER_BIRTHDAY = 50;
export const MAX_BIRTHDAY_IMPORT = 200;
/** Longest early reminder in days. */
export const MAX_LEAD_DAYS = 30;
