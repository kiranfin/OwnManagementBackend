import { BadGatewayException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, TransitConnection } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateTransitConnectionDto } from "./dto/create-transit-connection.dto";
import { CreateTransitPlaceDto } from "./dto/create-transit-place.dto";
import { TransitActiveQueryDto } from "./dto/transit-active-query.dto";
import { TransitStopSearchQueryDto } from "./dto/transit-stop-search-query.dto";
import { UpdateTransitConnectionDto } from "./dto/update-transit-connection.dto";
import { UpdateTransitPlaceDto } from "./dto/update-transit-place.dto";

const EFA_BASE_URL = "https://www3.vvs.de/mngvvs";
const REQUEST_TIMEOUT_MS = 9000;

type EfaLocation = {
  id?: string;
  name?: string;
  disassembledName?: string;
  coord?: [number, number];
  type?: string;
  matchQuality?: number;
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

type EfaSystemMessage = {
  code?: number;
  module?: string;
  text?: string;
  type?: string;
};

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

type EfaJourney = {
  interchanges?: number;
  legs?: EfaLeg[];
};

type EfaTripResponse = {
  journeys?: EfaJourney[];
  systemMessages?: EfaSystemMessage[];
};

@Injectable()
export class TransitService {
  constructor(private readonly prisma: PrismaService) {}

  findPlaces(userId: string) {
    return this.prisma.transitPlace.findMany({
      include: { connections: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
      orderBy: [{ createdAt: "asc" }],
      where: { userId }
    });
  }

  createPlace(userId: string, dto: CreateTransitPlaceDto) {
    return this.prisma.transitPlace.create({
      data: {
        icon: dto.icon,
        latitude: dto.latitude,
        longitude: dto.longitude,
        name: dto.name.trim(),
        radiusKm: dto.radiusKm ?? 1.5,
        userId
      },
      include: { connections: true }
    });
  }

  async updatePlace(userId: string, id: string, dto: UpdateTransitPlaceDto) {
    await this.ensurePlaceExists(userId, id);

    return this.prisma.transitPlace.update({
      data: this.toPlaceUpdateData(dto),
      include: { connections: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
      where: { id }
    });
  }

  async removePlace(userId: string, id: string) {
    await this.ensurePlaceExists(userId, id);

    await this.prisma.transitPlace.delete({ where: { id } });

    return { success: true };
  }

  async createConnection(userId: string, placeId: string, dto: CreateTransitConnectionDto) {
    await this.ensurePlaceExists(userId, placeId);

    return this.prisma.transitConnection.create({
      data: {
        destinationId: dto.destinationId,
        destinationName: dto.destinationName.trim(),
        icon: dto.icon,
        name: dto.name.trim(),
        originId: dto.originId,
        originName: dto.originName.trim(),
        place: { connect: { id: placeId } },
        sortOrder: dto.sortOrder ?? 0
      }
    });
  }

  async updateConnection(userId: string, id: string, dto: UpdateTransitConnectionDto) {
    await this.ensureConnectionExists(userId, id);

    return this.prisma.transitConnection.update({
      data: this.toConnectionUpdateData(dto),
      where: { id }
    });
  }

  async removeConnection(userId: string, id: string) {
    await this.ensureConnectionExists(userId, id);

    await this.prisma.transitConnection.delete({ where: { id } });

    return { success: true };
  }

  async getActive(userId: string, query: TransitActiveQueryDto) {
    const places = await this.findPlaces(userId);
    const activePlace = this.selectActivePlace(places, query);

    if (!activePlace) {
      return {
        connections: [],
        generatedAt: new Date().toISOString(),
        place: null,
        provider: "vvs"
      };
    }

    const connections = await Promise.all(
      activePlace.connections.map(async (connection) => {
        try {
          return {
            ...connection,
            error: null,
            live: await this.getNextJourney(connection)
          };
        } catch (error) {
          return {
            ...connection,
            error: error instanceof Error ? error.message : "Verbindung konnte nicht geladen werden.",
            live: null
          };
        }
      })
    );

    return {
      connections,
      generatedAt: new Date().toISOString(),
      place: activePlace,
      provider: "vvs"
    };
  }

  async searchStops(query: TransitStopSearchQueryDto) {
    const url = new URL(`${EFA_BASE_URL}/XML_STOPFINDER_REQUEST`);

    url.searchParams.set("SpEncId", "0");
    url.searchParams.set("coordOutputFormat", "WGS84[dd.ddddd]");
    url.searchParams.set("limit", String(query.limit ?? 8));
    url.searchParams.set("name_sf", query.query);
    url.searchParams.set("outputFormat", "rapidJSON");
    url.searchParams.set("type_sf", "stop");

    const data = await this.fetchJson<EfaStopFinderResponse>(url);

    return {
      locations: (data.locations ?? [])
        .filter((location) => location.type === "stop" && location.id && location.name)
        .map((location) => ({
          id: location.id!,
          latitude: this.toNullableNumber(location.coord?.[0]),
          longitude: this.toNullableNumber(location.coord?.[1]),
          matchQuality: location.matchQuality ?? null,
          name: location.name!,
          parentName: location.parent?.name ?? location.properties?.mainLocality ?? null,
          shortName: location.disassembledName ?? location.name!,
          stopId: location.properties?.stopId ?? null
        })),
      provider: "vvs",
      query: query.query
    };
  }

  private async getNextJourney(connection: TransitConnection) {
    const url = new URL(`${EFA_BASE_URL}/XML_TRIP_REQUEST2`);

    url.searchParams.set("calcNumberOfTrips", "3");
    url.searchParams.set("coordOutputFormat", "WGS84[dd.ddddd]");
    url.searchParams.set("itdTripDateTimeDepArr", "dep");
    url.searchParams.set("language", "de");
    url.searchParams.set("name_destination", connection.destinationId);
    url.searchParams.set("name_origin", connection.originId);
    url.searchParams.set("outputFormat", "rapidJSON");
    url.searchParams.set("type_destination", "stopID");
    url.searchParams.set("type_origin", "stopID");
    url.searchParams.set("useRealtime", "1");

    const data = await this.fetchJson<EfaTripResponse>(url);
    const journey = data.journeys?.find((item) => item.legs?.length);

    if (!journey) {
      const providerError = data.systemMessages?.find((message) => message.type === "error");
      throw new BadGatewayException(providerError?.text || "Keine VVS-Verbindung gefunden.");
    }

    const legs = journey.legs ?? [];
    const transitLegs = legs.filter((leg) => leg.transportation);
    const firstLeg = transitLegs[0] ?? legs[0];
    const lastLeg = transitLegs[transitLegs.length - 1] ?? legs[legs.length - 1] ?? firstLeg;
    const plannedDeparture = firstLeg?.origin?.departureTimePlanned ?? null;
    const realtimeDeparture = firstLeg?.origin?.departureTimeEstimated ?? plannedDeparture;
    const plannedArrival = lastLeg?.destination?.arrivalTimePlanned ?? null;
    const realtimeArrival = lastLeg?.destination?.arrivalTimeEstimated ?? plannedArrival;

    return {
      delayMinutes: this.diffMinutes(plannedDeparture, realtimeDeparture),
      direction: firstLeg?.transportation?.destination?.name ?? null,
      durationMinutes: this.toNullableNumber(firstLeg?.duration) === null ? null : Math.round((firstLeg.duration ?? 0) / 60),
      interchanges: journey.interchanges ?? Math.max(0, transitLegs.length - 1),
      legs: transitLegs.map((leg) => ({
        destinationName: leg.destination?.parent?.name ?? leg.destination?.name ?? null,
        lineName: leg.transportation?.disassembledName ?? leg.transportation?.number ?? leg.transportation?.name ?? null,
        originName: leg.origin?.parent?.name ?? leg.origin?.name ?? null,
        plannedDeparture: leg.origin?.departureTimePlanned ?? null,
        productName: leg.transportation?.product?.name ?? null,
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

  private selectActivePlace(places: Awaited<ReturnType<TransitService["findPlaces"]>>, query: TransitActiveQueryDto) {
    if (!places.length) {
      return null;
    }

    if (typeof query.latitude !== "number" || typeof query.longitude !== "number") {
      return places[0];
    }

    const placesWithDistance = places
      .map((place) => ({
        ...place,
        distanceKm: this.distanceKm(query.latitude!, query.longitude!, place.latitude, place.longitude)
      }))
      .sort((left, right) => left.distanceKm - right.distanceKm);

    const nearest = placesWithDistance[0];

    return nearest && nearest.distanceKm <= nearest.radiusKm ? nearest : null;
  }

  private async ensurePlaceExists(userId: string, id: string) {
    const place = await this.prisma.transitPlace.findFirst({ where: { id, userId } });

    if (!place) {
      throw new NotFoundException("Transit place not found");
    }

    return place;
  }

  private async ensureConnectionExists(userId: string, id: string) {
    const connection = await this.prisma.transitConnection.findFirst({
      where: {
        id,
        place: { userId }
      }
    });

    if (!connection) {
      throw new NotFoundException("Transit connection not found");
    }

    return connection;
  }

  private toPlaceUpdateData(dto: UpdateTransitPlaceDto): Prisma.TransitPlaceUpdateInput {
    const data: Prisma.TransitPlaceUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.icon !== undefined) data.icon = dto.icon;
    if (dto.latitude !== undefined) data.latitude = dto.latitude;
    if (dto.longitude !== undefined) data.longitude = dto.longitude;
    if (dto.radiusKm !== undefined) data.radiusKm = dto.radiusKm;

    return data;
  }

  private toConnectionUpdateData(dto: UpdateTransitConnectionDto): Prisma.TransitConnectionUpdateInput {
    const data: Prisma.TransitConnectionUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.icon !== undefined) data.icon = dto.icon;
    if (dto.originId !== undefined) data.originId = dto.originId;
    if (dto.originName !== undefined) data.originName = dto.originName.trim();
    if (dto.destinationId !== undefined) data.destinationId = dto.destinationId;
    if (dto.destinationName !== undefined) data.destinationName = dto.destinationName.trim();
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;

    return data;
  }

  private async fetchJson<T>(url: URL): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      const data = (await response.json()) as T;

      if (!response.ok) {
        throw new BadGatewayException(`VVS request failed with HTTP ${response.status}`);
      }

      return data;
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }

      const reason = error instanceof Error ? error.message : "unknown error";
      throw new BadGatewayException(`VVS request failed: ${reason}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  private diffMinutes(planned: string | null, realtime: string | null) {
    if (!planned || !realtime) {
      return null;
    }

    const plannedTime = new Date(planned).getTime();
    const realtimeTime = new Date(realtime).getTime();

    if (Number.isNaN(plannedTime) || Number.isNaN(realtimeTime)) {
      return null;
    }

    return Math.round((realtimeTime - plannedTime) / 60_000);
  }

  private distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
    const radius = 6371;
    const deltaLat = this.toRadians(lat2 - lat1);
    const deltaLon = this.toRadians(lon2 - lon1);
    const a =
      Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
      Math.cos(this.toRadians(lat1)) * Math.cos(this.toRadians(lat2)) * Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2);

    return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private toNullableNumber(value: number | null | undefined) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }

  private toRadians(value: number) {
    return (value * Math.PI) / 180;
  }
}
