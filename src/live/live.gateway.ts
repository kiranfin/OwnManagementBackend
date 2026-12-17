import { Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { OnGatewayConnection, OnGatewayDisconnect, WebSocketGateway } from "@nestjs/websockets";
import type { RawData, WebSocket } from "ws";
import { AuthService } from "../auth/auth.service";
import { LiveHubService } from "./live-hub.service";
import { CLOSE_UNAUTHORIZED, parseAuthMessage } from "./live-protocol";

/** A socket that has not sent a valid token by then is closed. */
const AUTH_TIMEOUT_MS = 5000;
const PING_EVERY_MS = 30 * 1000;
/** The only thing a client sends is its token. */
const MAX_PAYLOAD_BYTES = 4096;

type Session = { alive: boolean; authTimer: NodeJS.Timeout; userId: string | null };

/**
 * The socket the app keeps open at `/api/live`. The token goes in the first message and never in the URL, because URLs
 * end up in proxy logs. A socket without a valid token is closed, one that stops answering pings is dropped.
 */
@WebSocketGateway({ maxPayload: MAX_PAYLOAD_BYTES, path: "/api/live" })
export class LiveGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LiveGateway.name);
  private readonly sessions = new Map<WebSocket, Session>();
  private pingTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly auth: AuthService,
    private readonly hub: LiveHubService
  ) {}

  onModuleInit() {
    this.pingTimer = setInterval(() => this.pingAll(), PING_EVERY_MS);
    this.pingTimer.unref();
  }

  onModuleDestroy() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    for (const [socket, session] of this.sessions) {
      clearTimeout(session.authTimer);
      socket.terminate();
    }
  }

  handleConnection(socket: WebSocket) {
    const session: Session = {
      alive: true,
      authTimer: setTimeout(() => socket.close(CLOSE_UNAUTHORIZED, "auth timeout"), AUTH_TIMEOUT_MS),
      userId: null
    };

    this.sessions.set(socket, session);
    socket.on("pong", () => {
      session.alive = true;
    });
    socket.once("message", (data) => void this.authenticate(socket, session, data));
  }

  handleDisconnect(socket: WebSocket) {
    const session = this.sessions.get(socket);
    if (!session) return;

    clearTimeout(session.authTimer);
    if (session.userId) this.hub.remove(session.userId, socket);
    this.sessions.delete(socket);
  }

  private async authenticate(socket: WebSocket, session: Session, data: RawData) {
    const token = parseAuthMessage(Buffer.isBuffer(data) ? data.toString("utf8") : null);
    const userId = token ? await this.userOf(token) : null;

    if (!userId) {
      // The token and the reason stay out of the log, a bad token is an ordinary event.
      this.logger.debug("Live socket refused");
      socket.close(CLOSE_UNAUTHORIZED, "unauthorized");
      return;
    }

    clearTimeout(session.authTimer);
    // The socket may have gone away while the token was checked.
    if (!this.sessions.has(socket)) return;

    session.userId = userId;
    this.hub.add(userId, socket);
    socket.send(JSON.stringify({ type: "ready" }));
  }

  private async userOf(token: string): Promise<string | null> {
    try {
      return (await this.auth.verifyAccessToken(token)).id;
    } catch {
      // verifyAccessToken throws 401 for a bad or expired token, which is the answer here.
      return null;
    }
  }

  private pingAll() {
    for (const [socket, session] of this.sessions) {
      if (!session.alive) {
        socket.terminate();
        continue;
      }

      session.alive = false;
      socket.ping();
    }
  }
}
