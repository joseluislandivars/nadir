// @vitest-environment node
import { PNG } from "pngjs";
import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/imagery/tiles/route";
import { proxyImage } from "@/lib/server/runtime";

vi.mock("@/lib/server/runtime", () => ({
  allow: () => true,
  clientKey: () => "local",
  proxyImage: vi.fn(),
}));
vi.mock("@/lib/server/search", () => ({ tileUpstream: async () => "https://example.org/tile" }));

const tile = () => GET(new Request("http://localhost/api/imagery/tiles?source=sentinel-2&item=sample&z=3&x=1&y=2"));

it("keeps the underlying map visible during provider outages and allows a retry", async () => {
  vi.mocked(proxyImage)
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new Error("timeout"));
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await tile();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("image/png");
    const png = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
    expect([png.width, png.height, png.data[3]]).toEqual([1, 1, 0]);
  }
  const recovered = new Response("available");
  vi.mocked(proxyImage).mockResolvedValueOnce(recovered);
  expect(await tile()).toBe(recovered);
});
