import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const filters = process.argv.slice(2).filter(argument => argument !== "--");
const tests = readdirSync(new URL("../test/", import.meta.url))
  .filter(file => file.endsWith(".test.mjs") && (!filters.length || filters.some(filter => file.includes(filter))));
if (!tests.length) {
  process.stderr.write("No API test files matched.\n");
  process.exitCode = 1;
} else {
  const result = spawnSync(process.execPath, ["--test", "--test-concurrency=1", ...tests.map(file => "test/" + file)], {
    stdio: "inherit",
  });
  process.exitCode = result.status ?? 1;
}
