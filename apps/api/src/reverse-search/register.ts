import { pilotSigns } from "@signbridge/api-sdk/mock";
import { labelMapSchema } from "@signbridge/ml-contract";
import { Database } from "../auth/database.js";
import { readConfig } from "../config.js";
import { readArtifact } from "../packs/artifact-file.js";
import { registerBundle } from "../packs/model-bundle.js";
import { reverseManifestHash, reverseModel } from "./model.js";

// Register the verified ONNX bundle, then bind its indices to the stable Pilot dictionary IDs.
export async function registerReverse(database: Database) {
  await readArtifact(readConfig().MODEL_ARTIFACT_ROOT, reverseModel + "/manifest-onnx.json", { sha256: reverseManifestHash });
  await registerBundle(database, reverseModel);
  const bytes = await readArtifact(readConfig().MODEL_ARTIFACT_ROOT, reverseModel + "/labels.json", {
    sha256: "aad1c1ce8979c431259dd353f7f8bcae9163bdb9017362d742b353917692670a", bytes: 72,
  });
  const labels = labelMapSchema.parse(JSON.parse(bytes.toString("utf8")));
  await database.$transaction(async tx => {
    for (const [label_index, gloss] of labels.entries()) {
      const sign = pilotSigns.find(item => item.gloss === gloss);
      if (!sign) throw new Error("Missing Pilot label mapping");
      const row = await tx.modelLabel.upsert({
        where: { version_label_index: { version: reverseModel, label_index } }, update: {},
        create: { version: reverseModel, label_index, sign_id: sign.id },
      });
      if (row.sign_id !== sign.id) throw new Error("Registered label mapping conflicts");
    }
  });
}
