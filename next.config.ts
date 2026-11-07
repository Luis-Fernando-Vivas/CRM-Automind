import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs", "postgres"],
  devIndicators: false,
};

export default nextConfig;
