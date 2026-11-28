import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // sources.yaml is read at runtime by the API routes: ship it with them.
  outputFileTracingIncludes: {
    "/api/**": ["./sources.yaml"],
  },
  serverExternalPackages: ["linkedom", "@mozilla/readability"],
};

export default nextConfig;
