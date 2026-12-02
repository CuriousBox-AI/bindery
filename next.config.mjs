/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  pageExtensions: ["js", "jsx", "ts", "tsx", "mdx"],
  transpilePackages: ["@libpdf/core"],
  images: {
    minimumCacheTTL: 2592000, // 30 days
    remotePatterns: prepareRemotePatterns(),
  },
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [
      {
        source: "/",
        destination: "/dashboard",
        permanent: false,
      },
      {
        source: "/settings",
        destination: "/settings/general",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
      {
        source: "/view/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        // Embed routes may be iframed from anywhere.
        source: "/view/:path*/embed",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
      {
        source: "/unsubscribe",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "@tremor/react",
      "date-fns",
      "lodash",
    ],
    outputFileTracingIncludes: {
      "/api/mupdf/*": ["./node_modules/mupdf/dist/*.wasm"],
    },
    missingSuspenseWithCSRBailout: false,
    serverComponentsExternalPackages: ["mupdf", "ioredis", "bullmq"],
  },
  webpack: (config) => {
    // Optional dependencies of @libpdf/core that we don't use.
    config.resolve.alias = {
      ...config.resolve.alias,
      "@google-cloud/kms": false,
      "@google-cloud/secret-manager": false,
    };
    return config;
  },
};

function prepareRemotePatterns() {
  const patterns = [];

  // Uploaded files are served from the S3-compatible storage endpoint.
  const storageEndpoint = process.env.NEXT_PRIVATE_UPLOAD_ENDPOINT;
  if (storageEndpoint) {
    const url = new URL(storageEndpoint);
    patterns.push({
      protocol: url.protocol.replace(":", ""),
      hostname: url.hostname,
      ...(url.port ? { port: url.port } : {}),
    });
  }

  // Google profile pictures (only relevant when Google login is enabled).
  patterns.push({ protocol: "https", hostname: "lh3.googleusercontent.com" });

  if (process.env.NODE_ENV === "development") {
    patterns.push({ protocol: "http", hostname: "localhost" });
  }

  return patterns;
}

export default nextConfig;
