import { requireOptionalNativeModule, requireNativeViewManager } from "expo-modules-core";
import type { ComponentType } from "react";
import type { ViewProps } from "react-native";

export interface VisionPredictionResult {
  label: string;
  confidence: number;
  probabilities: number[];
  insufficientSignal: boolean;
  preprocessMs: number;
  inferenceMs: number;
  totalMs: number;
  previewFps: number;
  framesCaptured: number;
}

export interface ExtractedLandmarksResult {
  frames: [number, number, number][][];
  framesCaptured: number;
  previewFps: number;
}

export interface GoldenFixtureParityResult {
  name: string;
  top1Match: boolean;
  expectedTop1: string;
  actualTop1: string;
  maxProbabilityDelta: number;
  maxTensorDelta: number;
}

export interface SignBridgeVisionNativeModule {
  loadModel(
    modelPath: string,
    manifestJson: string,
    labelsPath: string,
  ): Promise<boolean>;
  startSession(): Promise<boolean>;
  stopSession(): Promise<void>;
  startCapture(): Promise<void>;
  stopAndPredict(mirrored: boolean): Promise<VisionPredictionResult>;
  stopAndExtractLandmarks(mirrored: boolean): Promise<ExtractedLandmarksResult>;
  evaluateGoldenFixtures(
    manifestJson: string,
    goldenJson: string,
    modelPath: string,
    labelsPath: string,
  ): Promise<GoldenFixtureParityResult[]>;
}

export const SignBridgeVisionNative =
  requireOptionalNativeModule<SignBridgeVisionNativeModule>("SignBridgeVision");

export interface SignBridgeVisionViewProps extends ViewProps {
  active?: boolean;
  facing?: "front" | "back";
  onFpsSample?: (event: { nativeEvent: { fps: number } }) => void;
}

export const SignBridgeVisionView: ComponentType<SignBridgeVisionViewProps> | null =
  SignBridgeVisionNative
    ? requireNativeViewManager<SignBridgeVisionViewProps>("SignBridgeVision")
    : null;

