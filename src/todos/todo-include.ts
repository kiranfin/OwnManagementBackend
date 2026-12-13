import { Prisma } from "@prisma/client";

/** Every todo answer carries its category and its subtasks in list order. */
export const todoInclude = {
  category: true,
  subtasks: { orderBy: { position: "asc" } }
} satisfies Prisma.TodoInclude;

export type TodoWithRelations = Prisma.TodoGetPayload<{ include: typeof todoInclude }>;

/** Subtasks of one todo are capped so a sheet stays usable. */
export const MAX_SUBTASKS_PER_TODO = 30;
export const MAX_SUBTASK_TITLE_LENGTH = 200;
