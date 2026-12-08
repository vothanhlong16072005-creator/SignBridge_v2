import fs from "node:fs";
import path from "node:path";
import type { ExpoConfig } from "expo/config";

interface AndroidToolchain {
  compileSdk: number;
  targetSdk: number;
  buildToolsVersion: string;
  javaVersion: number;
}

export function readAndroidToolchain(
  propertiesPath = path.resolve(__dirname, "android-toolchain.properties"),
): AndroidToolchain {
  const raw = fs.readFileSync(propertiesPath, "utf8");
  const values = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex > 0) {
      values.set(
        trimmed.slice(0, eqIndex).trim(),
        trimmed.slice(eqIndex + 1).trim(),
      );
    }
  }

  return {
    compileSdk: Number(values.get("compileSdk") ?? "36"),
    targetSdk: Number(values.get("targetSdk") ?? "36"),
    buildToolsVersion: values.get("buildToolsVersion") ?? "36.0.0",
    javaVersion: Number(values.get("javaVersion") ?? "17"),
  };
}

const toolchain = readAndroidToolchain();

const config: ExpoConfig = {
  name: "SignBridge",
  slug: "signbridge-mobile",
  version: "0.1.0",
  orientation: "default",
  scheme: "signbridge",
  userInterfaceStyle: "light",
  android: {
    package: "com.signbridge.mobile",
    permissions: ["android.permission.CAMERA"],
  },
  plugins: [
    "expo-dev-client",
    "expo-sqlite",
    [
      "expo-build-properties",
      {
        android: {
          compileSdkVersion: toolchain.compileSdk,
          targetSdkVersion: toolchain.targetSdk,
          buildToolsVersion: toolchain.buildToolsVersion,
        },
      },
    ],
  ],
  extra: {
    androidToolchain: toolchain,
  },
};

export default config;

