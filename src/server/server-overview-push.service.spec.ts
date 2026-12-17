import { LiveHubService, LiveSocket } from "../live/live-hub.service";
import { ServerChanges } from "./server-changes";
import { PUSH_WINDOW_MS, ServerOverviewPush, pushDelay } from "./server-overview-push.service";
import { ServerOverview, ServerOverviewService } from "./server-overview.service";

describe("pushDelay", () => {
  it("lets the first push go at once and holds the next ones until the window is over", () => {
    expect(pushDelay(undefined, 1000)).toBe(0);
    expect(pushDelay(1000, 1000 + PUSH_WINDOW_MS)).toBe(0);
    expect(pushDelay(1000, 3000)).toBe(PUSH_WINDOW_MS - 2000);
  });
});

describe("ServerOverviewPush", () => {
  const overview = { servers: [] } as unknown as ServerOverview;

  function build() {
    const changes = new ServerChanges();
    const hub = new LiveHubService();
    const sent: string[] = [];
    const socket: LiveSocket = { readyState: 1, send: (data) => void sent.push(data) };
    const read = jest.fn(() => Promise.resolve(overview));
    const push = new ServerOverviewPush(changes, hub, { overview: read } as unknown as ServerOverviewService);

    return { changes, hub, push, read, sent, socket };
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("reads nothing while the user has no open socket", () => {
    const { changes, read } = build();

    changes.notify("u1");

    expect(read).not.toHaveBeenCalled();
  });

  it("pushes the first change at once and folds the next ones into one push after the window", async () => {
    const { changes, hub, push, read, sent, socket } = build();
    hub.add("u1", socket);

    changes.notify("u1");
    await jest.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);

    changes.notify("u1");
    changes.notify("u1");
    await jest.advanceTimersByTimeAsync(PUSH_WINDOW_MS - 1);
    expect(sent).toHaveLength(1);

    await jest.advanceTimersByTimeAsync(1);
    expect(sent).toHaveLength(2);
    expect(read).toHaveBeenCalledTimes(2);
    expect(JSON.parse(sent[1])).toEqual({ overview, type: "server.overview" });

    push.onModuleDestroy();
  });

  it("keeps the users apart", async () => {
    const { changes, hub, sent, socket } = build();
    hub.add("u1", socket);

    changes.notify("u2");
    await jest.advanceTimersByTimeAsync(0);

    expect(sent).toHaveLength(0);
  });
});
