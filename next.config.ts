import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/securityHeaders";

// The footer's build tag (src/lib/buildInfo.ts): only the short commit hash Vercel provides and the build date are
// copied into the page, and only when the hash is present and looks like one. Nothing else from the environment.
const sha = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").trim().slice(0, 7).toLowerCase();
const buildSha = /^[0-9a-f]{7}$/.test(sha) ? sha : "";
const buildDate = buildSha ? new Date().toISOString().slice(0, 10) : "";

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    NEXT_PUBLIC_BUILD_SHA: buildSha,
    NEXT_PUBLIC_BUILD_DATE: buildDate,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
