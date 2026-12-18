import { ServiceView } from "./service-views";
import { countServices } from "./server-overview.service";

const view = (status: ServiceView["status"]) => ({ status }) as ServiceView;

describe("countServices", () => {
  it("counts by status, leaves paused out and keeps unknown in the total only", () => {
    expect(countServices([view("online"), view("online"), view("slow"), view("offline"), view("unknown"), view("paused")])).toEqual({
      offline: 1,
      online: 2,
      slow: 1,
      total: 5
    });
  });
});
