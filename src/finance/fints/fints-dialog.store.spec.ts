import { NotFoundException } from "@nestjs/common";
import { FINTS_PENDING_TTL_MS } from "../finance.constants";
import { FintsDialogStore } from "./fints-dialog.store";

const resume = () => Promise.resolve({ data: null, status: "done" as const });

describe("FintsDialogStore", () => {
  it("returns a dialog to its owner", () => {
    const store = new FintsDialogStore();
    const id = store.create("u1", "Bitte bestätigen", resume, 1000);

    expect(store.get("u1", id, 2000).challenge).toBe("Bitte bestätigen");
  });

  it("does not show a dialog to another user", () => {
    const store = new FintsDialogStore();
    const id = store.create("u1", "x", resume, 1000);

    expect(() => store.get("u2", id, 1500)).toThrow(NotFoundException);
  });

  it("forgets a dialog after five minutes", () => {
    const store = new FintsDialogStore();
    const id = store.create("u1", "x", resume, 1000);

    expect(() => store.get("u1", id, 1000 + FINTS_PENDING_TTL_MS)).toThrow(NotFoundException);
  });

  it("extends the life of a dialog that goes on to another round", () => {
    const store = new FintsDialogStore();
    const id = store.create("u1", "x", resume, 0);

    store.update(id, "again", resume, FINTS_PENDING_TTL_MS - 1);

    expect(store.get("u1", id, FINTS_PENDING_TTL_MS + 10).challenge).toBe("again");
  });

  it("removes a dialog", () => {
    const store = new FintsDialogStore();
    const id = store.create("u1", "x", resume, 0);

    store.remove(id);

    expect(() => store.get("u1", id, 1)).toThrow(NotFoundException);
  });
});
