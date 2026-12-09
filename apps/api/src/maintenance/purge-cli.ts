import { setTimeout } from "node:timers/promises";
import { Database } from "../auth/database.js";
import { purgeExpired } from "./purge.js";

const db = new Database();
const watch = process.argv[2] === "--watch";
try {
  do {
    const counts = await purgeExpired(db);
    process.stdout.write(JSON.stringify(counts) + "\n");
    if (watch) await setTimeout(15 * 60_000);
  } while (watch);
} catch {
  process.stderr.write("Retention purge failed.\n");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
