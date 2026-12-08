import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { INVITE_LINK_PATH } from "./households/household-code";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const port = configService.get<number>("PORT", 3000);

  // The invite page is opened by people in a browser, so it lives at the root and not under /api.
  app.setGlobalPrefix("api", { exclude: [`${INVITE_LINK_PATH}/:code`] });
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
      whitelist: true
    })
  );

  await app.listen(port);
}

void bootstrap();
