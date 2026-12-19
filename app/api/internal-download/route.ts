import { handleAssetDownload } from "@/lib/server/asset-download";

function allowed(request: Request): boolean {
  return request.headers.get("x-nadir-internal") === "1";
}

export function GET(request: Request) {
  if (!allowed(request)) return new Response(null, { status: 404 });
  return handleAssetDownload(request);
}

export function HEAD(request: Request) {
  if (!allowed(request)) return new Response(null, { status: 404 });
  return handleAssetDownload(request);
}
