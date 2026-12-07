import { BadGatewayException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, TransitConnection } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateTransitConnectionDto } from "./dto/create-transit-connection.dto";
import { CreateTransitPlaceDto } from "./dto/create-transit-place.dto";
import { TransitActiveQueryDto } from "./dto/transit-active-query.dto";
import { TransitStopSearchQueryDto } from "./dto/transit-stop-search-query.dto";
import { UpdateTransitConnectionDto } from "./dto/update-transit-connection.dto";
import { UpdateTransitPlaceDto } from "./dto/update-transit-place.dto";
import { searchEfaStops } from "./efa-stop.client";
import { fetchTrip, findJourney, findNextJourney, mapJourney, nextBerlinDayStart } from "./efa-trip.client";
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
        userId,
        walkMinutes: dto.walkMinutes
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

    const connections = await Promise.all(activePlace.connections.map((connection) => this.mapConnectionWithLive(connection)));

    return {
      connections,
      generatedAt: new Date().toISOString(),
      place: activePlace,
      provider: "vvs"
    };
  }

  async getOverview(userId: string, query: TransitActiveQueryDto) {
    const places = await this.findPlaces(userId);
    const activePlace = this.selectActivePlace(places, query);
    const placesWithLive = await Promise.all(
      places.map(async (place) => ({
        ...place,
        distanceKm:
          typeof query.latitude === "number" && typeof query.longitude === "number"
            ? this.distanceKm(query.latitude, query.longitude, place.latitude, place.longitude)
            : null,
        connections: await Promise.all(place.connections.map((connection) => this.mapConnectionWithLive(connection)))
      }))
    );

    return {
      activePlaceId: activePlace?.id ?? null,
      generatedAt: new Date().toISOString(),
      places: placesWithLive,
      provider: "vvs"
    };
  }

  searchStops(query: TransitStopSearchQueryDto) {
    return searchEfaStops(query);
  }

  private async mapConnectionWithLive(connection: TransitConnection) {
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
  }

  private async getNextJourney(connection: TransitConnection) {
    const firstAttempt = await fetchTrip(connection);
    const firstJourney = findNextJourney(firstAttempt);

    if (firstJourney) {
      return mapJourney(firstJourney);
    }

    const fallbackAttempt = await fetchTrip(connection, nextBerlinDayStart());
    const fallbackJourney = findJourney(fallbackAttempt);

    if (!fallbackJourney) {
      const providerError = fallbackAttempt.systemMessages?.find((message) => message.type === "error");
      throw new BadGatewayException(providerError?.text || "Keine VVS-Verbindung gefunden.");
    }

    return mapJourney(fallbackJourney);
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
    if (dto.walkMinutes !== undefined) data.walkMinutes = dto.walkMinutes;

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

  private distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
    const radius = 6371;
    const deltaLat = this.toRadians(lat2 - lat1);
    const deltaLon = this.toRadians(lon2 - lon1);
    const a =
      Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
      Math.cos(this.toRadians(lat1)) * Math.cos(this.toRadians(lat2)) * Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2);

    return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private toRadians(value: number) {
    return (value * Math.PI) / 180;
  }
}
