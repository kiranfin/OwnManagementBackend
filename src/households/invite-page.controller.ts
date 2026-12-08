import { Controller, Get, Header, Param } from "@nestjs/common";
import { INVITE_LINK_PATH, isValidInviteCode, normalizeInviteCode } from "./household-code";
import { INVALID_INVITE_PAGE, renderInvitePage } from "./invite-page";

/**
 * Public page for `https://<host>/join/<code>` (no login, outside the `/api` prefix). It never checks the code
 * against the database, so it cannot be used to find out which codes exist.
 */
@Controller(INVITE_LINK_PATH)
export class InvitePageController {
  @Get(":code")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Referrer-Policy", "no-referrer")
  show(@Param("code") rawCode: string): string {
    const code = normalizeInviteCode(rawCode);

    return isValidInviteCode(code) ? renderInvitePage(code) : INVALID_INVITE_PAGE;
  }
}
