import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import type { Response } from "express";
import { Database } from "../auth/database.js";

@Controller()
export class HealthController {
  constructor(private readonly db: Database) {}

  @Get("healthz")
  health() {
    return {
      status: "ok",
      uptime_seconds: Math.floor(process.uptime()),
    };
  }

  @Get("readyz")
  async ready(@Res({ passthrough: true }) response: Response) {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return { status: "ready", database: "ok" };
    } catch {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: "unavailable", database: "error" };
    }
  }
}

