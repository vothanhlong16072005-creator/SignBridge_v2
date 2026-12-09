import { Database } from "../auth/database.js";
import { registerReverse } from "./register.js";

const db = new Database();
try {
  await registerReverse(db);
} catch {
  process.stderr.write("Reverse model registration failed. Verify the seed and model bundle.\n");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
