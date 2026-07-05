import { Injectable } from "@nestjs/common";
import { PriorityLane, Todo, TodoStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

type TodoWithCategory = Awaited<ReturnType<DashboardService["findOpenTodos"]>>[number];

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getToday(userId: string) {
    const today = this.getTodayRange();
    const now = new Date();

    const [openTodos, overdueTodos, dueTodayTodos, householdDueToday, householdOverdue, pinnedNotes, shoppingLists] =
      await Promise.all([
        this.findOpenTodos(userId),
        this.findOverdueTodos(userId, today.start),
        this.findDueTodayTodos(userId, today.start, today.end),
        this.findHouseholdDueToday(userId, today.start, now),
        this.findHouseholdOverdue(userId, today.start),
        this.findPinnedNotes(userId),
        this.findShoppingPreview(userId)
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
        dueToday: householdDueToday,
        overdue: householdOverdue
      },
      shopping: {
        preview: shoppingLists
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
      orderBy: [{ startAt: "asc" }, { deadline: "asc" }, { createdAt: "desc" }],
      where: {
        status: TodoStatus.OPEN,
        userId
      }
    });
  }

  private findOverdueTodos(userId: string, todayStart: Date) {
    return this.prisma.todo.findMany({
      include: { category: true },
      orderBy: [{ startAt: "asc" }, { deadline: "asc" }, { createdAt: "desc" }],
      where: {
        OR: [{ startAt: { lt: todayStart } }, { deadline: { lt: todayStart } }],
        status: TodoStatus.OPEN,
        userId
      }
    });
  }

  private findDueTodayTodos(userId: string, todayStart: Date, todayEnd: Date) {
    return this.prisma.todo.findMany({
      include: { category: true },
      orderBy: [{ startAt: "asc" }, { deadline: "asc" }, { createdAt: "desc" }],
      where: {
        OR: [
          {
            startAt: {
              gte: todayStart,
              lte: todayEnd
            }
          },
          {
            deadline: {
              gte: todayStart,
              lte: todayEnd
            }
          }
        ],
        status: TodoStatus.OPEN,
        userId
      }
    });
  }

  private findHouseholdDueToday(userId: string, todayStart: Date, now: Date) {
    return this.prisma.householdTask.findMany({
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "desc" }],
      where: {
        nextDueAt: {
          gte: todayStart,
          lte: now
        },
        userId
      }
    });
  }

  private findHouseholdOverdue(userId: string, todayStart: Date) {
    return this.prisma.householdTask.findMany({
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "desc" }],
      where: {
        nextDueAt: { lt: todayStart },
        userId
      }
    });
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

  private findShoppingPreview(userId: string) {
    return this.prisma.shoppingList.findMany({
      include: {
        items: {
          orderBy: [{ createdAt: "asc" }],
          take: 5,
          where: { checked: false }
        }
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 5,
      where: { userId }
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
