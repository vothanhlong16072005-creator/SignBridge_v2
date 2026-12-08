import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { notFound } from "../signs/published-content.js";

export const sha256 = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
export const contentDigest = (digest: string) => "sha-256=:" + Buffer.from(digest, "hex").toString("base64") + ":";

export async function openArtifact(root: string, key: string) {
  if (!root || key.split("/").some(part => !part || part === "." || part === ".." || /[\\:\u0000-\u001f]/.test(part))) {
    return notFound();
  }
  const path = await realpath(root).catch(notFound);
  const filePath = await realpath(path + sep + key).catch(notFound);
  const within = relative(path, filePath);
  if (!within || isAbsolute(within) || within === ".." || within.startsWith(".." + sep)) return notFound();
  const file = await open(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0)).catch(notFound);
  const stat = await file.stat().catch(async () => { await file.close(); return notFound(); });
  if (!stat.isFile()) {
    await file.close();
    return notFound();
  }
  return { file, bytes: stat.size };
}

export async function readArtifact(root: string, key: string, expected?: { bytes?: number; sha256: string }) {
  const { file, bytes } = await openArtifact(root, key);
  try {
    if (expected?.bytes !== undefined && bytes !== expected.bytes) throw new Error("Artifact size mismatch");
    const data = await file.readFile();
    if (expected && sha256(data) !== expected.sha256) throw new Error("Artifact digest mismatch");
    return data;
  } finally {
    await file.close();
  }
}
