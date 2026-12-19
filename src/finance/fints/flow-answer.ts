import { FintsDialogStore } from "./fints-dialog.store";
import { Flow } from "./fints-flow";

/** What the app gets for a bank dialog: finished, waiting for the approval on the phone, or failed. */
export type FlowAnswer<T> = { challenge: string; pendingId: string; status: "approval" } | { message: string; status: "failed" } | { result: T; status: "done" };

/**
 * Turns a flow into an answer. A flow that waits is parked in the store, the app asks again with the `pendingId`
 * until it is done. Pass the same id on the follow up so the dialog keeps its place.
 */
export function present<T>(store: FintsDialogStore, userId: string, flow: Flow<T>, pendingId?: string): FlowAnswer<T> {
  if (flow.status === "done") {
    if (pendingId) store.remove(pendingId);

    return { result: flow.data, status: "done" };
  }

  if (flow.status === "failed") {
    if (pendingId) store.remove(pendingId);

    return { message: flow.message, status: "failed" };
  }

  const resume = flow.resume as () => Promise<Flow<unknown>>;

  if (pendingId) {
    store.update(pendingId, flow.challenge, resume);

    return { challenge: flow.challenge, pendingId, status: "approval" };
  }

  return { challenge: flow.challenge, pendingId: store.create(userId, flow.challenge, resume), status: "approval" };
}
