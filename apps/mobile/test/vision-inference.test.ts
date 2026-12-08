import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { preprocessLandmarks } from "@signbridge/landmark-core";
import { modelManifestSchema } from "@signbridge/ml-contract";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import { OfflineLatencyTracker, percentile95 } from "@/inference/latency-tracker";
import {
  bindCameraAppStateCleanup,
  createOfflineVisionController,
  runPilotFixtureInference,
  type AppLifecycleState,
  type AppStateLike,
} from "@/inference/offline-vision";

describe("Task B2.5: Offline Vision, AppState camera cleanup, and Golden Fixture parity", () => {
  it("stops camera immediately when AppState transitions to background or inactive", () => {
    let listener: ((state: AppLifecycleState) => void) | null = null;
    const remove = vi.fn();
    const fakeAppState: AppStateLike = {
      addEventListener: (_event, handler) => {
        listener = handler;
        return { remove };
      },
    };
    const onStopCamera = vi.fn();

    const unbind = bindCameraAppStateCleanup(fakeAppState, onStopCamera);
    expect(listener).not.toBeNull();

    listener!("active");
    expect(onStopCamera).not.toHaveBeenCalled();

    listener!("inactive");
    expect(onStopCamera).toHaveBeenCalledTimes(1);

    listener!("background");
    expect(onStopCamera).toHaveBeenCalledTimes(2);

    unbind();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("matches pilot-golden.json probabilities within < 0.01 delta", () => {
    const result = runPilotFixtureInference(true);
    expect(result.label).toBe("eat");
    expect(result.insufficientSignal).toBe(true); // 0.197 < 0.8 threshold
    for (let i = 0; i < pilotGolden.probabilities.length; i += 1) {
      const delta = Math.abs(
        (result.probabilities[i] ?? 0) - (pilotGolden.probabilities[i] ?? 0),
      );
      expect(delta).toBeLessThan(0.01);
    }
  });

  it("verifies asl-practice-baseline-1 golden_fixtures.json preprocessing parity across all 4 cases", () => {
    const manifestPath = path.resolve(
      __dirname,
      "../../../ml-studio/artifacts/asl-practice-baseline-1/manifest-litert.json",
    );
    const goldenPath = path.resolve(
      __dirname,
      "../../../ml-studio/artifacts/asl-practice-baseline-1/golden_fixtures.json",
    );
    const manifest = modelManifestSchema.parse(
      JSON.parse(fs.readFileSync(manifestPath, "utf8")),
    );
    const golden = JSON.parse(fs.readFileSync(goldenPath, "utf8")) as {
      cases: Array<{
        name: string;
        mirrored: boolean;
        frames: Array<Array<[number, [number | null, number | null, number | null]]>>;
        tensor: number[];
      }>;
    };

    expect(golden.cases).toHaveLength(4);
    for (const c of golden.cases) {
      const expanded = c.frames.map((sparse) => {
        const dense: Array<readonly [number, number, number] | null> =
          Array.from({ length: 543 }, () => null);
        for (const [idx, coords] of sparse) {
          dense[idx] = [
            coords[0] ?? Number.NaN,
            coords[1] ?? Number.NaN,
            coords[2] ?? Number.NaN,
          ];
        }
        return dense;
      });

      const actual = preprocessLandmarks(expanded, manifest, c.mirrored);
      expect(actual.length).toBe(c.tensor.length);
      for (let i = 0; i < c.tensor.length; i += 1) {
        expect(Math.abs((actual[i] ?? 0) - (c.tensor[i] ?? 0))).toBeLessThan(
          1e-5,
        );
      }
    }
  });

  it("tracks latency p95 and runs offline vision controller cleanly", async () => {
    const controller = createOfflineVisionController();
    const runtime = await controller.loadPackModel({
      modelUri: null,
      labelsUri: null,
    });
    expect(runtime).toBe("fixture-fallback");
    expect(await controller.startSession()).toBe(true);
    await controller.startCapture();
    const pred = await controller.stopAndPredict({
      mirrored: true,
      targetGloss: "water",
      captureStartMs: Date.now() - 100,
    });
    expect(pred.label).toBe("eat");
    await controller.stopSession();

    const tracker = new OfflineLatencyTracker();
    tracker.record({
      captureToDisplayMs: 320,
      gestureEndToDisplayMs: 120,
      preprocessMs: 12,
      inferenceMs: 25,
      previewFps: 29,
      runtime: "litert",
      recordedAt: "2026-12-08T10:00:00Z",
    });
    tracker.record({
      captureToDisplayMs: 410,
      gestureEndToDisplayMs: 180,
      preprocessMs: 15,
      inferenceMs: 30,
      previewFps: 27,
      runtime: "litert",
      recordedAt: "2026-12-08T10:01:00Z",
    });
    expect(percentile95([120, 180])).toBe(180);
    expect(tracker.summary().avgPreviewFps).toBe(28);
  });
});
