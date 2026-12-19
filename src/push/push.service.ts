import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EXPO_PUSH_URL, FINANCE_PUSH_CHANNEL_ID, PUSH_BATCH_SIZE, SHARED_PUSH_CHANNEL_ID, UNI_PUSH_CHANNEL_ID } from "./push.constants";

/** What the app needs to open the right screen when the message is tapped. */
export type PushData = { id?: string; module: "finance" | "household" | "shopping" | "uni" };

export type PushPayload = { body: string; data: PushData; title: string };

/** Each module has its own Android notification channel, so the user can mute them one by one. */
const CHANNELS: Record<PushData["module"], string> = {
  finance: FINANCE_PUSH_CHANNEL_ID,
  household: SHARED_PUSH_CHANNEL_ID,
  shopping: SHARED_PUSH_CHANNEL_ID,
  uni: UNI_PUSH_CHANNEL_ID
};

const channelFor = (payload: PushPayload) => CHANNELS[payload.data.module];

type Ticket = { details?: { error?: string }; status: "error" | "ok" };

/** Registered devices and sending through the Expo push API. Tokens are never written to the log. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Saves the token for the user. A device that was used by another account before moves to this one. */
  async registerDevice(userId: string, token: string, platform: string) {
    await this.prisma.pushDevice.upsert({
      create: { platform, token, userId },
      update: { lastSeenAt: new Date(), platform, userId },
      where: { token }
    });

    return { success: true };
  }

  /** Only removes a token of the user themself, so nobody can unregister the device of someone else. */
  async removeDevice(userId: string, token: string) {
    await this.prisma.pushDevice.deleteMany({ where: { token, userId } });

    return { success: true };
  }

  /** Sends one message to every device of the users. Never throws: a failed push must not fail the request behind it. */
  async sendToUsers(userIds: string[], payload: PushPayload) {
    if (userIds.length === 0) return;

    try {
      const devices = await this.prisma.pushDevice.findMany({ select: { token: true }, where: { userId: { in: userIds } } });
      const tokens = devices.map((device) => device.token);

      for (let start = 0; start < tokens.length; start += PUSH_BATCH_SIZE) {
        await this.sendBatch(tokens.slice(start, start + PUSH_BATCH_SIZE), payload);
      }
    } catch (error) {
      this.logger.warn(`Push failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  private async sendBatch(tokens: string[], payload: PushPayload) {
    const response = await fetch(EXPO_PUSH_URL, {
      body: JSON.stringify(
        tokens.map((to) => ({ body: payload.body, channelId: channelFor(payload), data: payload.data, sound: "default", title: payload.title, to }))
      ),
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      method: "POST"
    });

    if (!response.ok) {
      this.logger.warn(`Expo push answered ${response.status}`);
      return;
    }

    const { data: tickets } = (await response.json()) as { data?: Ticket[] };
    // The tickets come back in the order of the messages.
    const gone = tokens.filter((_, index) => tickets?.[index]?.details?.error === "DeviceNotRegistered");

    if (gone.length > 0) await this.prisma.pushDevice.deleteMany({ where: { token: { in: gone } } });
  }
}
