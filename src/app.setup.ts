import { INestApplication, ValidationPipe } from "@nestjs/common";
import { INVITE_LINK_PATH } from "./households/household-code";

/** Prefix and validation shared by the real server and the e2e tests, so both behave the same. */
export function configureApp(app: INestApplication) {
  // The invite page is opened by people in a browser, so it lives at the root and not under /api.
  app.setGlobalPrefix("api", { exclude: [`${INVITE_LINK_PATH}/:code`] });
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
      whitelist: true
    })
  );
}
