import { Prisma } from "@prisma/client";

/** A watchlist entry is always answered with its seasons and episodes in order. */
export const watchItemInclude = {
  seasons: {
    include: { episodes: { orderBy: { episodeNumber: "asc" } } },
    orderBy: { seasonNumber: "asc" }
  }
} satisfies Prisma.WatchItemInclude;
