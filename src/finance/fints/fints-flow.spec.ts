import { chain, guard, toFlow } from "./fints-flow";
import { FintsStep } from "./readonly-fints";

const approval = (ref: string): FintsStep<string> => ({ challenge: "Bitte in der App bestätigen", status: "needs_approval", tanReference: ref });

describe("fints flow", () => {
  it("passes a finished step on", async () => {
    const result = await chain(toFlow<number>({ data: 2, status: "done" }, jest.fn()), (n) => Promise.resolve({ data: n * 2, status: "done" as const }));

    expect(result).toEqual({ data: 4, status: "done" });
  });

  it("stops at a failure and skips the rest", async () => {
    const next = jest.fn();
    const result = await chain(toFlow<number>({ message: "PIN falsch", status: "failed" }, jest.fn()), next);

    expect(result).toEqual({ message: "PIN falsch", status: "failed" });
    expect(next).not.toHaveBeenCalled();
  });

  it("waits for the approval and then runs the rest of the chain", async () => {
    const again = jest
      .fn<Promise<FintsStep<string>>, [string]>()
      .mockResolvedValueOnce(approval("ref-2"))
      .mockResolvedValueOnce({ data: "konten", status: "done" });
    const next = jest.fn((data: string) => Promise.resolve({ data: data.toUpperCase(), status: "done" as const }));
    const flow = await chain(toFlow(approval("ref-1"), again), next);

    expect(flow.status).toBe("approval");
    expect(next).not.toHaveBeenCalled();

    if (flow.status !== "approval") throw new Error("unreachable");

    const stillWaiting = await flow.resume();

    expect(stillWaiting.status).toBe("approval");
    expect(again).toHaveBeenNthCalledWith(1, "ref-1");

    if (stillWaiting.status !== "approval") throw new Error("unreachable");

    expect(await stillWaiting.resume()).toEqual({ data: "KONTEN", status: "done" });
    expect(again).toHaveBeenNthCalledWith(2, "ref-2");
  });

  it("can wait twice in one chain", async () => {
    const first = toFlow(approval("a"), jest.fn().mockResolvedValue({ data: 1, status: "done" }));
    const flow = await chain(first, () => Promise.resolve(toFlow(approval("b"), jest.fn().mockResolvedValue({ data: 2, status: "done" }))));

    if (flow.status !== "approval") throw new Error("unreachable");

    const second = await flow.resume();

    expect(second.status).toBe("approval");

    if (second.status !== "approval") throw new Error("unreachable");

    expect(await second.resume()).toEqual({ data: 2, status: "done" });
  });
});

describe("guard", () => {
  it("reports a failure once and passes the flow on", async () => {
    const onFailed = jest.fn().mockResolvedValue(undefined);
    const flow = await guard(() => Promise.resolve({ message: "PIN falsch", status: "failed" as const }), onFailed);

    expect(flow.status).toBe("failed");
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledWith("PIN falsch");
  });

  it("turns a thrown error into a failure with a friendly message", async () => {
    const onFailed = jest.fn().mockResolvedValue(undefined);
    const error = new Error("socket hang up");
    const flow = await guard(() => Promise.reject(error), onFailed);

    expect(flow).toMatchObject({ status: "failed" });
    expect(onFailed).toHaveBeenCalledWith(expect.stringContaining("nicht erreichbar"), error);
  });

  it("also reports a failure that only happens after the approval", async () => {
    const onFailed = jest.fn().mockResolvedValue(undefined);
    const waiting = { challenge: "c", resume: () => Promise.resolve({ message: "abgelehnt", status: "failed" as const }), status: "approval" as const };
    const flow = await guard(() => Promise.resolve(waiting), onFailed);

    expect(onFailed).not.toHaveBeenCalled();

    if (flow.status !== "approval") throw new Error("unreachable");

    await flow.resume();

    expect(onFailed).toHaveBeenCalledWith("abgelehnt");
  });
});
