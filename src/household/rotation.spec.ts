import { nextAssignee } from "./rotation";

describe("nextAssignee", () => {
  const members = ["kiran", "lea"];

  it("hands the routine to the member who did not complete it", () => {
    expect(nextAssignee(members, "kiran", "kiran")).toBe("lea");
    expect(nextAssignee(members, "lea", "lea")).toBe("kiran");
  });

  it("passes it back when someone does the other person's turn", () => {
    expect(nextAssignee(members, "lea", "kiran")).toBe("lea");
  });

  it("works when nobody was assigned yet", () => {
    expect(nextAssignee(members, null, "kiran")).toBe("lea");
  });

  it("keeps the assignee when rotation is not possible", () => {
    expect(nextAssignee(["kiran"], "kiran", "kiran")).toBe("kiran");
    expect(nextAssignee(["a", "b", "c"], "a", "a")).toBe("a");
    expect(nextAssignee(members, "kiran", "stranger")).toBe("kiran");
  });
});
