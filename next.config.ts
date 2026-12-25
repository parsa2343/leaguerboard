import type { NextConfig } from "next";

const isGitHubPages = process.env.GITHUB_PAGES === "true";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = isGitHubPages
  ? {
      output: "export",
      images: { unoptimized: true },
      basePath,
      assetPrefix: basePath ? `${basePath}/` : undefined,
      trailingSlash: true,
    }
  : {};

export default nextConfig;

