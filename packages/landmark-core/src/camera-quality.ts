export type LuminanceStatus = "ok" | "too_dark" | "too_bright";

export interface LuminanceAssessment {
  status: LuminanceStatus;
  meanLuma: number;
}

export type HandSafeZoneStatus = "ok" | "no_hands" | "out_of_frame";

export interface HandSafeZoneAssessment {
  status: HandSafeZoneStatus;
  visibleFrames: number;
  messageVi: string;
}

type LandmarkPoint = readonly [number, number, number] | null | undefined;
type LandmarkFrame = readonly LandmarkPoint[];

const DARK_LUMA_THRESHOLD = 45;
const BRIGHT_LUMA_THRESHOLD = 225;
const HAND_START_INDEX = 501;
const HAND_END_INDEX = 542;
const SAFE_MIN = 0.06;
const SAFE_MAX = 0.94;

/** Assess average frame luminance (0-255 scale) to warn about dark or overexposed camera lighting. */
export function assessFrameLuminance(lumaSamples: readonly number[]): LuminanceAssessment {
  const valid = lumaSamples.filter(value => Number.isFinite(value));
  if (valid.length === 0) {
    return { status: "ok", meanLuma: 128 };
  }
  const sum = valid.reduce((acc, value) => acc + Math.max(0, Math.min(255, value)), 0);
  const meanLuma = Math.round((sum / valid.length) * 10) / 10;
  if (meanLuma < DARK_LUMA_THRESHOLD) {
    return { status: "too_dark", meanLuma };
  }
  if (meanLuma > BRIGHT_LUMA_THRESHOLD) {
    return { status: "too_bright", meanLuma };
  }
  return { status: "ok", meanLuma };
}

/** Check whether at least one hand is visible and inside the [0.06, 0.94] safe zone across holistic-543 frames. */
export function evaluateHandSafeZone(frames: readonly LandmarkFrame[]): HandSafeZoneAssessment {
  if (frames.length === 0) {
    return {
      status: "no_hands",
      visibleFrames: 0,
      messageVi: "Chưa thấy bàn tay trong khung hình. Hãy đưa tay vào vùng an toàn.",
    };
  }

  let visibleFrames = 0;
  let outOfBoundsFrames = 0;

  for (const frame of frames) {
    let hasVisiblePoint = false;
    let hasOutOfFramePoint = false;
    const upper = Math.min(HAND_END_INDEX + 1, frame.length);
    for (let idx = HAND_START_INDEX; idx < upper; idx += 1) {
      const point = frame[idx];
      if (!point) continue;
      const x = point[0];
      const y = point[1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x === 0 && y === 0) continue;
      hasVisiblePoint = true;
      if (x < SAFE_MIN || x > SAFE_MAX || y < SAFE_MIN || y > SAFE_MAX) {
        hasOutOfFramePoint = true;
      }
    }
    if (hasVisiblePoint) {
      visibleFrames += 1;
      if (hasOutOfFramePoint) {
        outOfBoundsFrames += 1;
      }
    }
  }

  if (visibleFrames === 0) {
    return {
      status: "no_hands",
      visibleFrames: 0,
      messageVi: "Chưa nhận diện được bàn tay. Hãy giơ tay rõ trước camera.",
    };
  }

  if (outOfBoundsFrames > Math.floor(visibleFrames / 2)) {
    return {
      status: "out_of_frame",
      visibleFrames,
      messageVi: "Bàn tay hơi sát mép khung hình. Vui lòng lùi nhẹ ra giữa khung.",
    };
  }

  return {
    status: "ok",
    visibleFrames,
    messageVi: "Khung hình bàn tay đạt chuẩn.",
  };
}

