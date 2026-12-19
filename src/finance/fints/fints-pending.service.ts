import { Injectable } from "@nestjs/common";
import { FintsDialogStore } from "./fints-dialog.store";
import { FlowAnswer, present } from "./flow-answer";

/** Answers the app's polling while a bank dialog waits for the approval on the phone (connect and sync share it). */
@Injectable()
export class FintsPendingService {
  constructor(private readonly store: FintsDialogStore) {}

  /** The bank is asked once per call. The app polls every 2 seconds until the approval is there. */
  async poll(userId: string, pendingId: string): Promise<FlowAnswer<unknown>> {
    const dialog = this.store.get(userId, pendingId);
    const flow = await dialog.resume();

    return present(this.store, userId, flow, pendingId);
  }
}
