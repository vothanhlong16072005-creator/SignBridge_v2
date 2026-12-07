import { describe, expect, it } from "vitest";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import { BoundedFrameQueue } from "@/lib/inference/bounded-queue";
import {
  expandSparseFrame,
  PILOT_MANIFEST,
  runMockInference,
  verifyGoldenFixture,
} from "@/lib/inference/golden-runner";
import { createEdgeInferenceClient } from "@/lib/inference/worker-client";

describe("Edge AI Web Worker & Golden Fixture Inference", () => {
  it("matches @signbridge/ml-contract golden fixture tensor and probabilities", () => {
    const report = verifyGoldenFixture();
    expect(report.ok).toBe(true);
    expect(report.maxTensorDiff).toBeLessThan(1e-6);
    expect(report.maxProbDiff).toBeLessThan(1e-6);
    expect(report.modelVersion).toBe("wave0-pilot");
    expect(report.topLabel).toBe("eat");
  });

  it("drops oldest frame in BoundedFrameQueue when full", () => {
    const queue = new BoundedFrameQueue<string>(2);
    expect(queue.enqueue("frame-1").droppedItem).toBeNull();
    expect(queue.enqueue("frame-2").droppedItem).toBeNull();

    const overflow = queue.enqueue("frame-3");
    expect(overflow.droppedItem).toBe("frame-1");
    expect(overflow.droppedCount).toBe(1);
    expect(queue.size).toBe(2);

    expect(queue.dequeue()).toBe("frame-2");
    expect(queue.dequeue()).toBe("frame-3");
  });

  it("flags insufficient_signal when no hand/required landmarks are detected", () => {
    const emptyFrame = expandSparseFrame([]);
    const prediction = runMockInference([emptyFrame], PILOT_MANIFEST);
    expect(prediction.insufficientSignal).toBe(true);
    expect(prediction.reason).toBe("insufficient_hands");
    expect(prediction.confidence).toBe(0);
  });

  it("runs mock-inference via EdgeInferenceClient and drops stale frames under burst load", async () => {
    const client = createEdgeInferenceClient({
      forceInlineFallback: true,
      maxQueueSize: 1,
    });
    const initRes = await client.init({ mode: "mock-inference" });
    expect(initRes.mode).toBe("mock-inference");

    const frames = pilotGolden.frames.map((sparse) =>
      expandSparseFrame(
        sparse as unknown as ReadonlyArray<
          readonly [number, readonly [number, number, number]]
        >,
      ),
    );

    const p1 = client.predict(frames, pilotGolden.mirrored);
    const p2 = client.predict(frames, pilotGolden.mirrored);
    const p3 = client.predict(frames, pilotGolden.mirrored);

    const results = await Promise.all([p1, p2, p3]);
    expect(results[0]).toBeNull(); // dropped
    expect(results[1]).toBeNull(); // dropped
    expect(results[2]?.label).toBe("eat");
    expect(client.getStats().droppedFrames).toBe(2);

    client.dispose();
  });
});

