import { execSync } from "node:child_process";
import type { NextConfig } from "next";

function appCommit(): string {
  const commit = execSync("node scripts/resolve-app-commit.mjs", { encoding: "utf8" }).trim();
  if (!/^[0-9a-f]{7}$/.test(commit)) {
    throw new Error("Could not resolve the short commit for this build.");
  }
  return commit;
}

/** Keep the publish from copying unused ONNX builds. The CPU runtime stays included for 4× upscale. */
const heavyNativeExcludes = [
  "./node_modules/onnxruntime-node/bin/napi-v6/darwin/**",
  "./node_modules/onnxruntime-node/bin/napi-v6/win32/**",
  "./node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**",
  "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_cuda.so",
  "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_tensorrt.so",
];

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_NADIR_COMMIT: appCommit(),
  },
  serverExternalPackages: ["onnxruntime-node", "h5wasm", "undici"],
  outputFileTracingExcludes: {
    "*": heavyNativeExcludes,
  },
  outputFileTracingIncludes: {
    "/api/imagery/upscale": [
      "./models/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime_providers_shared.so",
    ],
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "geolocation=(self)" },
        ],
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
