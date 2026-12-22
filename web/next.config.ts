import type { NextConfig } from "next";

// Static export: the app is a set of HTML/JS files plus precomputed JSON aggregates in public/data.
// No server, no GRID keys, no database at runtime.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
};

export default nextConfig;
