import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "expo-modules-core": path.resolve(
        __dirname,
        "./test/shims/expo-modules-core.ts",
      ),
      "react-native": path.resolve(__dirname, "./test/shims/react-native.ts"),
    },
  },
  test: {
    environment: "node",
    globals: true,
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
