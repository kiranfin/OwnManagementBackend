import { findJourney, findNextJourney, mapJourney, toBerlinEfaDateTime } from "./efa-trip.client";

describe("toBerlinEfaDateTime", () => {
  it("uses Berlin winter and summer time", () => {
    expect(toBerlinEfaDateTime(new Date("2026-12-09T07:14:00Z"))).toEqual({ date: "20261209", time: "0814" });
    expect(toBerlinEfaDateTime(new Date("2026-07-01T22:30:00Z"))).toEqual({ date: "20260702", time: "0030" });
  });
});

describe("journey selection", () => {
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * 60_000).toISOString();
  const journey = (departure: string) => ({ legs: [{ origin: { departureTimePlanned: departure }, transportation: { number: "U6" } }] });

  it("skips journeys that left more than a minute ago", () => {
    const data = { journeys: [journey(at(-5)), journey(at(3))] };

    expect(findNextJourney(data)).toBe(data.journeys[1]);
    expect(findNextJourney({ journeys: [journey(at(-5))] })).toBeNull();
  });

  it("finds the first journey with legs", () => {
    const data = { journeys: [{ legs: [] }, journey(at(1))] };

    expect(findJourney(data)).toBe(data.journeys[1]);
  });
});

describe("mapJourney", () => {
  it("flattens transit legs and computes the delay", () => {
    const mapped = mapJourney({
      legs: [
        { destination: { name: "Hbf" }, origin: { departureTimePlanned: "2026-12-09T08:00:00Z" } },
        {
          destination: { arrivalTimePlanned: "2026-12-09T08:20:00Z", name: "Vaihingen" },
          duration: 900,
          origin: {
            departureTimeEstimated: "2026-12-09T08:07:00Z",
            departureTimePlanned: "2026-12-09T08:05:00Z",
            name: "Hbf",
            properties: { platformName: "2" }
          },
          transportation: { destination: { name: "Herrenberg" }, disassembledName: "S1", product: { class: 1, name: "S-Bahn" } }
        }
      ]
    });

    expect(mapped).toMatchObject({
      delayMinutes: 2,
      direction: "Herrenberg",
      durationMinutes: 15,
      interchanges: 0,
      lineName: "S1",
      platform: "2",
      realtimeArrival: "2026-12-09T08:20:00Z"
    });
    expect(mapped.legs).toHaveLength(1);
    expect(mapped.legs[0]).toMatchObject({ durationMinutes: 15, originName: "Hbf", productName: "S-Bahn" });
  });
});
