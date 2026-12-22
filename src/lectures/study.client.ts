import { Injectable, Logger } from "@nestjs/common";
import { BodyTooLargeError, readTextLimited } from "../common/read-limited";
import { STUDY_MAX_BYTES, STUDY_TIMEOUT_MS } from "./lectures.constants";
import { StudyError, StudyErrorCode } from "./study-error";
import { parseStudyOverview, StudyOverview } from "./study-overview.parser";

const USER_AGENT = "OwnManagement";

const STATUS_ERRORS: Record<number, StudyErrorCode> = { 401: "unauthorized", 403: "unauthorized", 429: "rate_limited" };

/** Reads the overview of a KiranfinStudy server. Only the host is logged, never the key. */
@Injectable()
export class StudyClient {
  private readonly logger = new Logger(StudyClient.name);

  /** `baseUrl` must have passed `studyAddress`. Redirects are refused, so the key cannot reach another host. */
  async overview(baseUrl: string, key: string): Promise<StudyOverview> {
    const host = new URL(baseUrl).host;
    const overview = parseStudyOverview(await this.read(baseUrl, key, host));
    if (overview.dropped > 0) this.logger.warn(`${overview.dropped} broken entries from ${host} were left out`);

    return overview;
  }

  private async read(baseUrl: string, key: string, host: string): Promise<string> {
    try {
      const response = await fetch(`${baseUrl}/api/overview`, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT, "x-api-key": key },
        redirect: "error",
        signal: AbortSignal.timeout(STUDY_TIMEOUT_MS)
      });

      if (!response.ok) {
        await response.body?.cancel();
        this.logger.warn(`Study at ${host} answered ${response.status}`);
        throw new StudyError(STATUS_ERRORS[response.status] ?? (response.status >= 500 ? "unreachable" : "invalid"));
      }

      return (await readTextLimited(response, STUDY_MAX_BYTES)) ?? "";
    } catch (error) {
      if (error instanceof StudyError) throw error;

      const tooLarge = error instanceof BodyTooLargeError;
      this.logger.warn(`Study at ${host} could not be read: ${error instanceof Error ? error.name : "unknown error"}`);
      throw new StudyError(tooLarge ? "invalid" : "unreachable");
    }
  }
}
