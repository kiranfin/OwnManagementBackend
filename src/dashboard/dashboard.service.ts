import { Injectable } from "@nestjs/common";
import { Prisma, PriorityLane, Todo, TodoStatus } from "@prisma/client";
import { taskInclude, toTaskResponse } from "../household/household-task.mapper";
import { AccessService } from "../households/access.service";
import { PrismaService } from "../prisma/prisma.service";
import { itemInclude, itemOrder, toListResponse } from "../shopping/shopping.mapper";

type TodoWithCategory = Awaited<ReturnType<DashboardService["findOpenTodos"]>>[number];

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService
  ) {}

  async getToday(userId: string) {
    const today = this.getTodayRange();
    const now = new Date();
    const householdId = await this.access.householdIdOf(userId);

    const [openTodos, overdueTodos, dueTodayTodos, householdDueToday, householdOverdue, pinnedNotes, shoppingLists] =
      await Promise.all([
        this.findOpenTodos(userId),
        this.findOverdueTodos(userId, today.start),
        this.findDueTodayTodos(userId, today.start, today.end),
        this.findHouseholdDueToday(userId, householdId, today.start, now),
        this.findHouseholdOverdue(userId, householdId, today.start),
        this.findPinnedNotes(userId),
        this.findShoppingPreview(userId, householdId)
      ]);

    return {
      date: today.date,
      todos: {
        main: this.byPriorityLane(openTodos, PriorityLane.MAIN),
        side: this.byPriorityLane(openTodos, PriorityLane.SIDE),
        uniWork: this.byPriorityLane(openTodos, PriorityLane.UNI_WORK),
        overdue: overdueTodos,
        dueToday: dueTodayTodos
      },
      household: {
        dueToday: householdDueToday.map(toTaskResponse),
        overdue: householdOverdue.map(toTaskResponse)
      },
      shopping: {
        preview: shoppingLists.map(toListResponse)
      },
      notes: {
        pinned: pinnedNotes
      },
      integrations: {
        weather: null,
        news: null,
        mensa: null,
        vvs: null,
        serverStatus: null
      }
    };
  }

  private findOpenTodos(userId: string) {
    return this.prisma.todo.findMany({
      include: { category: true },
      orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
      where: {
        status: TodoStatus.OPEN,
        userId
      }
    });
  }

  private findOverdueTodos(userId: string, todayStart: Date) {
    return this.prisma.todo.findMany({
      include: { category: true },
      orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
      where: {
        startAt: { lt: todayStart },
        status: TodoStatus.OPEN,
        userId
      }
    });
  }

  private findDueTodayTodos(userId: string, todayStart: Date, todayEnd: Date) {
    return this.prisma.todo.findMany({
      include: { category: true },
      orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
      where: {
        startAt: {
          gte: todayStart,
          lte: todayEnd
        },
        status: TodoStatus.OPEN,
        userId
      }
    });
  }

  private findHouseholdDueToday(userId: string, householdId: string | null, todayStart: Date, now: Date) {
    return this.prisma.householdTask.findMany({
      include: taskInclude,
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "desc" }],
      where: {
        AND: [this.householdTasksForUser(userId, householdId)],
        nextDueAt: {
          gte: todayStart,
          lte: now
        }
      }
    });
  }

  private findHouseholdOverdue(userId: string, householdId: string | null, todayStart: Date) {
    return this.prisma.householdTask.findMany({
      include: taskInclude,
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "desc" }],
      where: {
        AND: [this.householdTasksForUser(userId, householdId)],
        nextDueAt: { lt: todayStart }
      }
    });
  }

  /** Routines the user has to do: visible to them and assigned to them or to both. */
  private householdTasksForUser(userId: string, householdId: string | null): Prisma.HouseholdTaskWhereInput {
    return {
      AND: [this.access.taskWhere(userId, householdId), { OR: [{ assigneeId: null }, { assigneeId: userId }] }]
    };
  }

  private findPinnedNotes(userId: string) {
    return this.prisma.note.findMany({
      orderBy: [{ updatedAt: "desc" }],
      take: 10,
      where: {
        pinned: true,
        userId
      }
    });
  }

  private findShoppingPreview(userId: string, householdId: string | null) {
    return this.prisma.shoppingList.findMany({
      include: {
        items: {
          include: itemInclude,
          orderBy: itemOrder,
          take: 5,
          where: { checked: false }
        }
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 5,
      where: this.access.listWhere(userId, householdId)
    });
  }

  private byPriorityLane(todos: TodoWithCategory[], priorityLane: PriorityLane) {
    return todos.filter((todo: Todo) => todo.priorityLane === priorityLane);
  }

  private getTodayRange() {
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);

    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    return {
      date: this.formatDate(start),
      end,
      start
    };
  }

  private formatDate(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }
}
