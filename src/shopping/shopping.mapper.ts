import { Prisma } from "@prisma/client";
import { personSelect, toPersonRef } from "../common/person";

/** Items in the order they were written down. The app sorts marked and checked ones itself. */
export const itemOrder: Prisma.ShoppingItemOrderByWithRelationInput[] = [{ createdAt: "asc" }, { id: "asc" }];

/** Who added and who checked an item, defined once so all endpoints return the same shape. */
export const itemInclude = {
  checkedBy: { select: personSelect },
  createdBy: { select: personSelect }
} satisfies Prisma.ShoppingItemInclude;

export const listInclude = {
  items: { include: itemInclude, orderBy: itemOrder }
} satisfies Prisma.ShoppingListInclude;

type ItemRow = Prisma.ShoppingItemGetPayload<{ include: typeof itemInclude }>;
type ListRow = Prisma.ShoppingListGetPayload<{ include: { items: { include: typeof itemInclude } } }>;

export function toItemResponse(item: ItemRow) {
  const { checkedBy, createdBy, ...rest } = item;

  return { ...rest, checkedBy: toPersonRef(checkedBy), createdBy: toPersonRef(createdBy) };
}

export function toListResponse(list: ListRow) {
  return { ...list, items: list.items.map(toItemResponse), shared: list.householdId !== null };
}
