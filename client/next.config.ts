import type { NextConfig } from "next";

// Where the browser's /api/:path* requests are forwarded (the Django server).
// Inside Docker Compose this is http://server:8000; locally http://localhost:8000.
const apiInternalUrl = (
  process.env.API_INTERNAL_URL ?? "http://localhost:8000"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [
      {
        // The trailing slash in the destination gives Django its canonical URL
        // (e.g. /api/auth/login/); Next strips trailing slashes on incoming paths.
        source: "/api/:path*",
        destination: `${apiInternalUrl}/api/:path*/`,
      },
      {
        // Product images are uploaded to Django and served from MEDIA_ROOT.
        source: "/media/:path*",
        destination: `${apiInternalUrl}/media/:path*`,
      },
    ];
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
