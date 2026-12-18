import { INestApplication, ValidationPipe } from "@nestjs/common";
import { WsAdapter } from "@nestjs/platform-ws";
import compression from "compression";
import { INVITE_LINK_PATH } from "./households/household-code";

/**
 * Answers smaller than this go out as they are: below about 1 KB gzip saves almost nothing and costs CPU on both sides.
 * Lists (todos, household, notes, watchlist, nutrition days) are far larger and shrink to a fraction.
 */
const COMPRESSION_THRESHOLD_BYTES = 1024;

/** Prefix, compression and validation shared by the real server and the e2e tests, so both behave the same. */
export function configureApp(app: INestApplication) {
  // The app's HTTP client asks for gzip and unpacks it on its own. Less data means a shorter radio time per request on
  // the phone. Images (watchlist covers) are left alone, `compression` only packs compressible content types.
  app.use(compression({ threshold: COMPRESSION_THRESHOLD_BYTES }));
  // The invite page is opened by people in a browser, so it lives at the root and not under /api.
  app.setGlobalPrefix("api", { exclude: [`${INVITE_LINK_PATH}/:code`] });
  // The live socket (`src/live`) speaks plain WebSocket, not Socket.IO.
  app.useWebSocketAdapter(new WsAdapter(app));
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
      whitelist: true
    })
  );
}
