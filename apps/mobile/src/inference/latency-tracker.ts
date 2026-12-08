export interface LatencySample {
  captureToDisplayMs: number;
  gestureEndToDisplayMs: number;
  preprocessMs: number;
  inferenceMs: number;
  previewFps: number;
  runtime: "litert" | "fixture-fallback";
  recordedAt: string;
}

export function percentile95(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * 0.95) - 1,
  );
  return sorted[idx] ?? 0;
}

export class OfflineLatencyTracker {
  private readonly samples: LatencySample[] = [];

  record(sample: LatencySample): void {
    this.samples.push(sample);
  }

  getSamples(): readonly LatencySample[] {
    return this.samples;
  }

  summary(): {
    count: number;
    p95GestureEndToDisplayMs: number;
    p95CaptureToDisplayMs: number;
    avgPreviewFps: number;
  } {
    const count = this.samples.length;
    if (count === 0) {
      return {
        count: 0,
        p95GestureEndToDisplayMs: 0,
        p95CaptureToDisplayMs: 0,
        avgPreviewFps: 0,
      };
    }
    const fpsSum = this.samples.reduce((acc, s) => acc + s.previewFps, 0);
    return {
      count,
      p95GestureEndToDisplayMs: percentile95(
        this.samples.map((s) => s.gestureEndToDisplayMs),
      ),
      p95CaptureToDisplayMs: percentile95(
        this.samples.map((s) => s.captureToDisplayMs),
      ),
      avgPreviewFps: fpsSum / count,
    };
  }
}

