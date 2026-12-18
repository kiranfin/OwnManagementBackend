import { TransitConnection } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { TransitService } from "./transit.service";
import * as trips from "./efa-trip.client";

jest.mock("./efa-trip.client");

const connection = { destinationId: "d1", id: "c1", originId: "o1" } as TransitConnection;
const placeWith = (connections: TransitConnection[]) => ({ connections, id: "p1", latitude: 48.7, longitude: 9.1, radiusKm: 2 });

function setup() {
  const prisma = { transitPlace: { findMany: jest.fn(() => Promise.resolve([placeWith([connection])])) } };
  return new TransitService(prisma as unknown as PrismaService);
}

const trip = {} as trips.EfaTripResponse;
const journey = {} as trips.EfaJourney;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(trips.nextBerlinDayStart).mockReturnValue({} as ReturnType<typeof trips.nextBerlinDayStart>);
  jest.mocked(trips.mapJourney).mockReturnValue({ line: "U12" } as unknown as ReturnType<typeof trips.mapJourney>);
});

describe("TransitService departures", () => {
  it("answers a second overview inside the cache time without asking VVS again", async () => {
    jest.mocked(trips.fetchTrip).mockResolvedValue(trip);
    jest.mocked(trips.findNextJourney).mockReturnValue(journey);
    const service = setup();

    await service.getOverview("u1", {});
    const fetchesAfterFirst = jest.mocked(trips.fetchTrip).mock.calls.length;
    const second = await service.getOverview("u1", {});

    expect(jest.mocked(trips.fetchTrip)).toHaveBeenCalledTimes(fetchesAfterFirst);
    expect(second.places[0].connections[0].live).toEqual({ line: "U12" });
  });

  it("starts today and tomorrow together and uses tomorrow when nothing is left today", async () => {
    let finishToday: (value: trips.EfaTripResponse) => void = () => undefined;
    jest.mocked(trips.fetchTrip).mockReturnValueOnce(new Promise((resolve) => (finishToday = resolve))).mockResolvedValueOnce(trip);
    jest.mocked(trips.findNextJourney).mockReturnValue(null);
    jest.mocked(trips.findJourney).mockReturnValue(journey);
    const service = setup();

    const overview = service.getOverview("u1", {});
    await new Promise((resolve) => setImmediate(resolve));

    // The fallback request is already out while today's request is still running.
    expect(jest.mocked(trips.fetchTrip)).toHaveBeenCalledTimes(2);

    finishToday(trip);
    expect((await overview).places[0].connections[0].live).toEqual({ line: "U12" });
  });

  it("reports the error of today's request, as before", async () => {
    jest.mocked(trips.fetchTrip).mockRejectedValueOnce(new Error("VVS request failed")).mockResolvedValueOnce(trip);
    const service = setup();

    const overview = await service.getOverview("u1", {});

    expect(overview.places[0].connections[0]).toMatchObject({ error: "VVS request failed", live: null });
  });
});
