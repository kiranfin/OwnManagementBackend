import { FintsStep } from "./readonly-fints";

const UNREACHABLE = "Die Bank ist gerade nicht erreichbar. Bitte versuch es später noch einmal.";

/**
 * A bank dialog that may stop at the push approval on the phone. `resume` asks the bank again and returns the
 * next state, so a flow of several bank calls can wait in the middle and go on after the approval.
 */
export type Flow<T> =
  | { status: "done"; data: T }
  | { status: "approval"; challenge: string; resume: () => Promise<Flow<T>> }
  | { status: "failed"; message: string };

/** Wraps one bank call. `again` repeats it with the reference the bank gave, until the approval is there. */
export function toFlow<T>(step: FintsStep<T>, again: (tanReference: string) => Promise<FintsStep<T>>): Flow<T> {
  if (step.status === "done") return { data: step.data, status: "done" };

  if (step.status === "failed") return { message: step.message, status: "failed" };

  return { challenge: step.challenge, resume: async () => toFlow(await again(step.tanReference), again), status: "approval" };
}

/** Runs `next` once the flow is done. An approval in between keeps the rest of the chain waiting behind it. */
export async function chain<T, U>(flow: Flow<T>, next: (data: T) => Promise<Flow<U>>): Promise<Flow<U>> {
  if (flow.status === "done") return next(flow.data);

  if (flow.status === "failed") return flow;

  return { challenge: flow.challenge, resume: async () => chain(await flow.resume(), next), status: "approval" };
}

/**
 * Runs a flow and reports its failure once, also when it only fails after the approval. A thrown error counts as a
 * failure, so a broken bank connection never reaches the person as an unexplained server error.
 */
export async function guard<T>(run: () => Promise<Flow<T>>, onFailed: (message: string, error?: unknown) => Promise<void>): Promise<Flow<T>> {
  let flow: Flow<T>;

  try {
    flow = await run();
  } catch (error) {
    await onFailed(UNREACHABLE, error);
    return { message: UNREACHABLE, status: "failed" };
  }

  if (flow.status === "failed") {
    await onFailed(flow.message);
    return flow;
  }

  if (flow.status === "approval") {
    const waiting = flow;

    return { challenge: waiting.challenge, resume: async () => guard(waiting.resume, onFailed), status: "approval" };
  }

  return flow;
}
