import { z } from "zod";
import { Database } from "../auth/database.js";
import { ApiError } from "../http/api-error.js";
import { registerBundle, versionSegment } from "./model-bundle.js";
import { buildPack } from "./pack-snapshot.js";

const [command, ...args] = process.argv.slice(2).filter(value => value !== "--");
const database = new Database();
try {
  if (command === "register-model") {
    const [version] = z.tuple([versionSegment]).parse(args);
    await registerBundle(database, version);
    process.stdout.write("Registered model " + version + "\n");
  } else if (command === "build") {
    const [packId, modelVersion, ...keys] = z.tuple([z.uuid(), versionSegment, z.string()]).rest(z.string()).parse(args);
    const lessons = keys.map(key => {
      const [lesson_id, revision] = z.tuple([z.uuid(), z.string().regex(/^[1-9]\d*$/)]).parse(key.split(":"));
      return { lesson_id, revision: Number(revision) };
    });
    const manifest = await buildPack(database, packId, modelVersion, lessons);
    process.stdout.write(JSON.stringify(manifest) + "\n");
  } else {
    throw new Error("Unknown pack command");
  }
} catch (error) {
  const code = error instanceof ApiError ? error.code : error instanceof z.ZodError ? "INVALID_INPUT" : "VERIFY_ENVIRONMENT_AND_ARTIFACTS";
  process.stderr.write("Pack command failed (" + code + ")\n");
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
