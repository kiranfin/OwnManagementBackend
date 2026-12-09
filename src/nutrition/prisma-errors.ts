import { Prisma } from "@prisma/client";

/** True when a unique constraint failed, for example a replayed outbox operation with the same clientId. */
export function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
