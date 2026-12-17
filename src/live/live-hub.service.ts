import { Injectable } from "@nestjs/common";

/** `WebSocket.OPEN` of the `ws` package, spelled out so the hub does not need the package. */
const SOCKET_OPEN = 1;

/** What the hub needs from a socket, so tests can use a plain object. */
export type LiveSocket = { readyState: number; send(data: string): void };

/** One message to the app: `type` says what happened, the rest is its content. */
export type LiveEvent = { type: string } & Record<string, unknown>;

/**
 * The open sockets of signed in users and the way to reach them. It knows nothing about modules: any service that has a
 * user id can call `send`, and the app decides what to do with the event by its type.
 */
@Injectable()
export class LiveHubService {
  private readonly sockets = new Map<string, Set<LiveSocket>>();

  add(userId: string, socket: LiveSocket) {
    const set = this.sockets.get(userId) ?? new Set<LiveSocket>();
    set.add(socket);
    this.sockets.set(userId, set);
  }

  remove(userId: string, socket: LiveSocket) {
    const set = this.sockets.get(userId);
    if (!set) return;

    set.delete(socket);
    if (set.size === 0) this.sockets.delete(userId);
  }

  /** Whether anyone listens for this user, so callers can skip work nobody would see. */
  hasSockets(userId: string): boolean {
    return (this.sockets.get(userId)?.size ?? 0) > 0;
  }

  /** Sends to every open socket of the user and returns how many got it. */
  send(userId: string, event: LiveEvent): number {
    const set = this.sockets.get(userId);
    if (!set) return 0;

    const message = JSON.stringify(event);
    let delivered = 0;

    for (const socket of set) {
      if (socket.readyState !== SOCKET_OPEN) continue;
      socket.send(message);
      delivered += 1;
    }

    return delivered;
  }
}
