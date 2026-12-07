import { TransitConnection } from "@prisma/client";
import { EFA_BASE_URL, EfaSystemMessage, fetchEfaJson, toNullableNumber } from "./efa-http";

type EfaPoint = {
  arrivalTimeEstimated?: string;
  arrivalTimePlanned?: string;
  departureTimeEstimated?: string;
  departureTimePlanned?: string;
  id?: string;
  name?: string;
  parent?: {
    id?: string;
    name?: string;
  };
  properties?: {
    platformName?: string;
    plannedPlatformName?: string;
  };
};

type EfaLeg = {
  destination?: EfaPoint;
  duration?: number;
  origin?: EfaPoint;
  transportation?: {
    disassembledName?: string;
    destination?: {
      name?: string;
    };
    name?: string;
    number?: string;
    product?: {
      class?: number;
      name?: string;
    };
  };
};

export type EfaJourney = {
  duration?: number;
  interchanges?: number;
  legs?: EfaLeg[];
};

export type EfaTripResponse = {
  journeys?: EfaJourney[];
  systemMessages?: EfaSystemMessage[];
};

/** Date and time in the format EFA expects: "20261207" and "0814", Berlin local time. */
export type EfaDateTime = {
  date: string;
  time: string;
};

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A trip that left up to a minute ago still counts as "next". */
const DEPARTED_GRACE_MS = MINUTE_MS;
const TRIPS_PER_REQUEST = "3";

/** A date in Berlin local time as EFA wants it. Intl handles summer and winter time. */
export function toBerlinEfaDateTime(date: Date): EfaDateTime {
  const parts = new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Berlin",
    year: "numeric"
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";

  return {
    date: `${part("year")}${part("month")}${part("day")}`,
    time: `${part("hour")}${part("minute")}`
  };
}

/** Midnight of the next day in Berlin, used when nothing is left today. */
export function nextBerlinDayStart(): EfaDateTime {
  return { ...toBerlinEfaDateTime(new Date(Date.now() + DAY_MS)), time: "0000" };
}

/** Asks VVS for the next trips of a connection, departing from the given moment on (now by default). */
export function fetchTrip(connection: TransitConnection, departureAt?: EfaDateTime) {
  const url = new URL(`${EFA_BASE_URL}/XML_TRIP_REQUEST2`);

  url.searchParams.set("calcNumberOfTrips", TRIPS_PER_REQUEST);
  url.searchParams.set("coordOutputFormat", "WGS84[dd.ddddd]");
  url.searchParams.set("itdTripDateTimeDepArr", "dep");
  url.searchParams.set("language", "de");
  url.searchParams.set("name_destination", connection.destinationId);
  url.searchParams.set("name_origin", connection.originId);
  url.searchParams.set("outputFormat", "rapidJSON");
  url.searchParams.set("type_destination", "stopID");
  url.searchParams.set("type_origin", "stopID");
  url.searchParams.set("useRealtime", "1");

  if (departureAt) {
    url.searchParams.set("itdDate", departureAt.date);
    url.searchParams.set("itdTime", departureAt.time);
  }

  return fetchEfaJson<EfaTripResponse>(url);
}

/** First journey that has legs, whatever its time. */
export function findJourney(data: EfaTripResponse) {
  return data.journeys?.find((item) => item.legs?.length) ?? null;
}

/** First journey that has not left yet. */
export function findNextJourney(data: EfaTripResponse) {
  const cutoff = Date.now() - DEPARTED_GRACE_MS;

  return (
    data.journeys?.find((journey) => {
      const departure = journeyDepartureTime(journey);

      return departure !== null && departure >= cutoff;
    }) ?? null
  );
}

function timestampOf(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();

  return Number.isNaN(timestamp) ? null : timestamp;
}

function journeyDepartureTime(journey: EfaJourney) {
  const legs = journey.legs ?? [];
  const firstTransitLeg = legs.find((leg) => leg.transportation) ?? legs[0];

  return timestampOf(firstTransitLeg?.origin?.departureTimeEstimated ?? firstTransitLeg?.origin?.departureTimePlanned);
}

function diffMinutes(planned: string | null, realtime: string | null) {
  const plannedTime = timestampOf(planned);
  const realtimeTime = timestampOf(realtime);

  if (plannedTime === null || realtimeTime === null) {
    return null;
  }

  return Math.round((realtimeTime - plannedTime) / MINUTE_MS);
}

function durationMinutes(journey: EfaJourney, plannedDeparture: string | null, plannedArrival: string | null) {
  if (typeof journey.duration === "number" && Number.isFinite(journey.duration)) {
    return Math.round(journey.duration / 60);
  }

  const start = timestampOf(plannedDeparture);
  const end = timestampOf(plannedArrival);

  return start !== null && end !== null && end >= start ? Math.round((end - start) / MINUTE_MS) : null;
}

/** Flattens an EFA journey to the departure, arrival and legs the app needs. */
export function mapJourney(journey: EfaJourney) {
  const legs = journey.legs ?? [];
  const transitLegs = legs.filter((leg) => leg.transportation);
  const firstLeg = transitLegs[0] ?? legs[0];
  const lastLeg = transitLegs[transitLegs.length - 1] ?? legs[legs.length - 1] ?? firstLeg;
  const plannedDeparture = firstLeg?.origin?.departureTimePlanned ?? null;
  const realtimeDeparture = firstLeg?.origin?.departureTimeEstimated ?? plannedDeparture;
  const plannedArrival = lastLeg?.destination?.arrivalTimePlanned ?? null;
  const realtimeArrival = lastLeg?.destination?.arrivalTimeEstimated ?? plannedArrival;

  return {
    delayMinutes: diffMinutes(plannedDeparture, realtimeDeparture),
    direction: firstLeg?.transportation?.destination?.name ?? null,
    durationMinutes: durationMinutes(journey, plannedDeparture, plannedArrival),
    interchanges: journey.interchanges ?? Math.max(0, transitLegs.length - 1),
    legs: transitLegs.map((leg) => ({
      delayMinutes: diffMinutes(leg.origin?.departureTimePlanned ?? null, leg.origin?.departureTimeEstimated ?? leg.origin?.departureTimePlanned ?? null),
      destinationName: leg.destination?.parent?.name ?? leg.destination?.name ?? null,
      direction: leg.transportation?.destination?.name ?? null,
      durationMinutes: toNullableNumber(leg.duration) === null ? null : Math.round((leg.duration ?? 0) / 60),
      lineName: leg.transportation?.disassembledName ?? leg.transportation?.number ?? leg.transportation?.name ?? null,
      originName: leg.origin?.parent?.name ?? leg.origin?.name ?? null,
      plannedArrival: leg.destination?.arrivalTimePlanned ?? null,
      plannedDeparture: leg.origin?.departureTimePlanned ?? null,
      platform: leg.origin?.properties?.platformName ?? leg.origin?.properties?.plannedPlatformName ?? null,
      productClass: leg.transportation?.product?.class ?? null,
      productName: leg.transportation?.product?.name ?? null,
      realtimeArrival: leg.destination?.arrivalTimeEstimated ?? leg.destination?.arrivalTimePlanned ?? null,
      realtimeDeparture: leg.origin?.departureTimeEstimated ?? leg.origin?.departureTimePlanned ?? null
    })),
    lineName: firstLeg?.transportation?.disassembledName ?? firstLeg?.transportation?.number ?? firstLeg?.transportation?.name ?? null,
    lineNumber: firstLeg?.transportation?.number ?? null,
    plannedArrival,
    plannedDeparture,
    platform: firstLeg?.origin?.properties?.platformName ?? firstLeg?.origin?.properties?.plannedPlatformName ?? null,
    productClass: firstLeg?.transportation?.product?.class ?? null,
    productName: firstLeg?.transportation?.product?.name ?? null,
    realtimeArrival,
    realtimeDeparture
  };
}
