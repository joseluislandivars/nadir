import { describe, expect, it } from "vitest";
import { attachmentHeaders, downloadResponse } from "@/lib/download";

describe("download headers", () => {
  it("sends GeoTIFF downloads as attachments with a known length", async () => {
    const upstream = new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 200,
      headers: {
        "content-type": "image/tiff",
        "content-length": "4",
      },
    });
    const response = downloadResponse(upstream, "scene.tif");
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-length")).toBe("4");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="scene.tif"');
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it("uses a probed length on GET when the provider omits Content-Length", () => {
    const upstream = new Response(new Uint8Array([9, 8]), {
      status: 200,
      headers: { "content-type": "image/tiff" },
    });
    const response = downloadResponse(upstream, "scene.tif", 305_000_000);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-length")).toBe("305000000");
    expect(response.headers.get("x-nadir-bytes")).toBe("305000000");
  });

  it("uses the same attachment headers for HEAD", () => {
    const headers = attachmentHeaders("scene.tif", 305_000_000);
    headers.set("Cache-Control", "private, no-store");
    const response = new Response(null, { status: 200, headers });
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-length")).toBe("305000000");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="scene.tif"');
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
