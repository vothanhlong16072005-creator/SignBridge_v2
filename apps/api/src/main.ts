import { createApp } from "./app.js";
import { readConfig } from "./config.js";

try {
  const { HOST, PORT } = readConfig();
  const app = await createApp();
  await app.listen(PORT, HOST);
} catch {
  process.stderr.write("SignBridge API failed to start.\n");
  process.exitCode = 1;
}
