import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
});

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://generativelanguage.googleapis.com https://vitals.vercel-insights.com https://api.github.com https://cdn.jsdelivr.net https://storage.googleapis.com",
      "img-src 'self' data: blob:",
      "media-src 'self' data: blob:",
      "worker-src 'self' blob:",
    ].join("; "),
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const isDesktopStatic = process.env.DESKTOP_STATIC_EXPORT === "1";

const webpackClientFallback = (config: { resolve?: { fallback?: Record<string, boolean> } }, ctx: { isServer: boolean }) => {
  if (!ctx.isServer) {
    config.resolve = config.resolve || {};
    config.resolve.fallback = { ...(config.resolve.fallback || {}), fs: false };
  }
  return config;
};

const nextConfig: NextConfig = isDesktopStatic
  ? {
      output: "export",
      images: { unoptimized: true },
      serverExternalPackages: ["sql.js"],
      webpack: webpackClientFallback,
    }
  : {
      output: process.env.DOCKER_BUILD === "1" ? "standalone" : undefined,
      serverExternalPackages: ["sql.js"],
      webpack: webpackClientFallback,
      outputFileTracingIncludes: {
        "/api/execute": [
          "./node_modules/sql.js/dist/sql-wasm.wasm",
          "./public/sql-wasm.wasm",
        ],
      },
      async headers() {
        return [{ source: "/(.*)", headers: securityHeaders }];
      },
    };

export default isDesktopStatic ? nextConfig : withSerwist(nextConfig);
