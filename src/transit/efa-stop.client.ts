import { EFA_BASE_URL, EfaSystemMessage, fetchEfaJson, toNullableNumber } from "./efa-http";
import { TransitStopSearchQueryDto } from "./dto/transit-stop-search-query.dto";

type EfaCoord = [number | string, number | string];

type EfaLocation = {
  id?: string;
  name?: string;
  disassembledName?: string;
  coord?: EfaCoord;
  type?: string;
  matchQuality?: number;
  assignedStops?: {
    coord?: EfaCoord;
    id?: string;
    properties?: {
      stopId?: string;
    };
  }[];
  parent?: {
    name?: string;
  };
  properties?: {
    mainLocality?: string;
    stopId?: string;
  };
};

type EfaStopFinderResponse = {
  locations?: EfaLocation[];
  systemMessages?: EfaSystemMessage[];
};

function readCoordinates(coord: EfaCoord | null | undefined) {
  const latitude = toNullableNumber(coord?.[0]);
  const longitude = toNullableNumber(coord?.[1]);

  if (latitude === null || longitude === null || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }

  return { latitude, longitude };
}

/** Some stop finder hits come without coordinates, the departure monitor of the stop has them. */
async function fetchStopCoordinates(stopId: string) {
  const url = new URL(`${EFA_BASE_URL}/XML_DM_REQUEST`);

  url.searchParams.set("coordOutputFormat", "WGS84[dd.ddddd]");
  url.searchParams.set("depType", "stopEvents");
  url.searchParams.set("limit", "1");
  url.searchParams.set("name_dm", stopId);
  url.searchParams.set("outputFormat", "rapidJSON");
  url.searchParams.set("type_dm", "stopID");
  url.searchParams.set("useRealtime", "1");

  try {
    const data = await fetchEfaJson<EfaStopFinderResponse>(url);
    const location = data.locations?.[0];

    return readCoordinates(location?.coord) ?? readCoordinates(location?.assignedStops?.[0]?.coord);
  } catch {
    // Coordinates are optional for a search hit, the stop is still usable without them.
    return null;
  }
}

/** Stops matching a search text, with coordinates where VVS provides them. */
export async function searchEfaStops(query: TransitStopSearchQueryDto) {
  const url = new URL(`${EFA_BASE_URL}/XML_STOPFINDER_REQUEST`);

  url.searchParams.set("SpEncId", "0");
  url.searchParams.set("coordOutputFormat", "WGS84[dd.ddddd]");
  url.searchParams.set("limit", String(query.limit ?? 8));
  url.searchParams.set("name_sf", query.query);
  url.searchParams.set("outputFormat", "rapidJSON");
  url.searchParams.set("type_sf", "stop");

  const data = await fetchEfaJson<EfaStopFinderResponse>(url);

  const locations = await Promise.all(
    (data.locations ?? [])
      .filter((location) => location.type === "stop" && location.id && location.name)
      .map(async (location) => {
        const coordinates = readCoordinates(location.coord) ?? (await fetchStopCoordinates(location.properties?.stopId ?? location.id!));

        return {
          id: location.id!,
          latitude: coordinates?.latitude ?? null,
          longitude: coordinates?.longitude ?? null,
          matchQuality: location.matchQuality ?? null,
          name: location.name!,
          parentName: location.parent?.name ?? location.properties?.mainLocality ?? null,
          shortName: location.disassembledName ?? location.name!,
          stopId: location.properties?.stopId ?? null
        };
      })
  );

  return {
    locations,
    provider: "vvs",
    query: query.query
  };
}
