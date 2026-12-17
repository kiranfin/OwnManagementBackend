import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);
  const port = configService.get<number>("PORT", 3000);

  // One reverse proxy in front: its X-Forwarded-Proto and Host give the right address when PUBLIC_BASE_URL is not set.
  app.set("trust proxy", 1);
  configureApp(app);

  await app.listen(port);
}

void bootstrap();
