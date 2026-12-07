import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@signbridge/api-sdk",
    "@signbridge/landmark-core",
    "@signbridge/ml-contract",
    "@signbridge/shared-domain",
  ],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

