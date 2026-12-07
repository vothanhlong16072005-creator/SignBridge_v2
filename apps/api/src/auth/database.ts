import { Injectable } from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../prisma/generated/client.js";
import type { Prisma } from "../../prisma/generated/client.js";
import { readConfig } from "../config.js";
import type { UserId } from "./identity.js";

@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const connectionString = readConfig().DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required");
    super({ adapter: new PrismaPg({ connectionString }) });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  withUserLock<T>(userId: UserId, operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
      return operation(tx);
    });
  }
}
