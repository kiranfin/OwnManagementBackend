import { HouseholdRole, Prisma } from "@prisma/client";
import { detachMember } from "./household-membership";

function createTx(remaining: { userId: string }[]) {
  return {
    household: { delete: jest.fn() },
    householdMember: {
      delete: jest.fn(),
      findMany: jest.fn().mockResolvedValue(remaining),
      update: jest.fn()
    },
    householdTask: { updateMany: jest.fn() },
    shoppingList: { updateMany: jest.fn() }
  };
}

const asTx = (tx: ReturnType<typeof createTx>) => tx as unknown as Prisma.TransactionClient;

describe("detachMember", () => {
  it("removes the member and frees their assignments and the rotation", async () => {
    const tx = createTx([{ userId: "lea" }]);

    await detachMember(asTx(tx), { householdId: "h1", role: HouseholdRole.MEMBER, userId: "kiran" });

    expect(tx.householdMember.delete).toHaveBeenCalledWith({ where: { userId: "kiran" } });
    expect(tx.householdTask.updateMany).toHaveBeenCalledWith({
      data: { assigneeId: null },
      where: { assigneeId: "kiran", householdId: "h1" }
    });
    expect(tx.householdTask.updateMany).toHaveBeenCalledWith({
      data: { rotate: false },
      where: { householdId: "h1", rotate: true }
    });
    expect(tx.household.delete).not.toHaveBeenCalled();
    expect(tx.householdMember.update).not.toHaveBeenCalled();
  });

  it("keeps shared entries with the household when the other person stays", async () => {
    const tx = createTx([{ userId: "lea" }]);

    await detachMember(asTx(tx), { householdId: "h1", role: HouseholdRole.MEMBER, userId: "kiran" });

    expect(tx.shoppingList.updateMany).not.toHaveBeenCalled();
  });

  it("makes the remaining member the owner when the owner leaves", async () => {
    const tx = createTx([{ userId: "lea" }]);

    await detachMember(asTx(tx), { householdId: "h1", role: HouseholdRole.OWNER, userId: "kiran" });

    expect(tx.householdMember.update).toHaveBeenCalledWith({
      data: { role: HouseholdRole.OWNER },
      where: { userId: "lea" }
    });
  });

  it("turns shared entries into private ones of the last member and deletes the household", async () => {
    const tx = createTx([]);

    await detachMember(asTx(tx), { householdId: "h1", role: HouseholdRole.OWNER, userId: "kiran" });

    expect(tx.householdTask.updateMany).toHaveBeenCalledWith({
      data: { householdId: null, userId: "kiran" },
      where: { householdId: "h1" }
    });
    expect(tx.shoppingList.updateMany).toHaveBeenCalledWith({
      data: { householdId: null, userId: "kiran" },
      where: { householdId: "h1" }
    });
    expect(tx.household.delete).toHaveBeenCalledWith({ where: { id: "h1" } });
  });
});
