/** Close code for a socket that did not authenticate (4000 to 4999 are free for applications). */
export const CLOSE_UNAUTHORIZED = 4401;

/** The first message of a socket: `{ "type": "auth", "token": "<access token>" }`. Null for anything else. */
export function parseAuthMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;

  try {
    const message: unknown = JSON.parse(raw);
    if (typeof message !== "object" || message === null) return null;

    const { token, type } = message as { token?: unknown; type?: unknown };
    return type === "auth" && typeof token === "string" && token.length > 0 ? token : null;
  } catch {
    // Not JSON: it is no auth message, and the caller closes the socket.
    return null;
  }
}
