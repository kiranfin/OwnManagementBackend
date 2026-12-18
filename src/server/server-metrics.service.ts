import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { RANGES, bucketSamples } from "./metrics-buckets";
import { MetricRange, ServerMetrics } from "./server.types";

/** CPU, memory and network history of one server, read from the minute samples the agent's reports produce. */
@Injectable()
export class ServerMetricsService {
  constructor(private readonly prisma: PrismaService) {}

  /** At most 10080 rows (7 days of minutes) are read and bucketed in memory. */
  async getMetrics(serverId: string, range: MetricRange): Promise<ServerMetrics> {
    const since = new Date(Date.now() - RANGES[range].windowSeconds * 1000);
    const rows = await this.prisma.serverSample.findMany({
      orderBy: { at: "asc" },
      select: { at: true, cpu: true, memTotal: true, memUsed: true, netIn: true, netOut: true },
      where: { at: { gte: since }, serverId }
    });

    return bucketSamples(rows, range);
  }
}
