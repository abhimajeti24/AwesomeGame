import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship raw TS — transpile them in the Next build.
  transpilePackages: ["@linkup/types", "@linkup/db"],
};

export default nextConfig;
