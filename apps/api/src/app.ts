import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module.js";
import { readConfig } from "./config.js";
import { ApiExceptionFilter } from "./http/exception.filter.js";

export async function createApp(module: Type<unknown> = AppModule) {
  const config = readConfig();
  const app = await NestFactory.create<NestExpressApplication>(module, { logger: false, abortOnError: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header("x-request-id")?.trim();
    const requestId = incoming && /^[A-Za-z0-9._:-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.setHeader("X-Request-Id", requestId);
    next();
  });
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new ApiExceptionFilter());
  app.disable("x-powered-by");
  if (config.CORS_ORIGINS.length) {
    app.enableCors({
      origin: config.CORS_ORIGINS,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      exposedHeaders: ["X-Request-Id", "Content-Digest"],
    });
  }
  app.enableShutdownHooks();
  return app;
}
