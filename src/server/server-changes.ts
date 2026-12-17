import { Injectable } from "@nestjs/common";

type Listener = (userId: string) => void;

/**
 * "Something changed in this user's server module". Services that write (reports, backends, servers, connect) call
 * `notify`, the live push listens. It sits between them so none of them needs the overview, which needs all of them.
 */
@Injectable()
export class ServerChanges {
  private readonly listeners = new Set<Listener>();

  notify(userId: string) {
    for (const listener of this.listeners) listener(userId);
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
  }
}
