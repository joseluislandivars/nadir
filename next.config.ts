import { execSync } from "node:child_process";
import type { NextConfig } from "next";

function appCommit(): string {
  const fromEnv = [process.env.GITHUB_SHA, process.env.NADIR_APP_COMMIT].find(
    (value) => value && /^[0-9a-f]{7,40}$/i.test(value),
  );
  if (fromEnv) return fromEnv.slice(0, 7).toLowerCase();
  try {
    return execSync("git rev-parse --short=7 HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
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
