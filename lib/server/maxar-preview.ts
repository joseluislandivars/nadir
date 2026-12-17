import "server-only";
import { fromUrl, type GeoTIFFImage } from "geotiff";
import { AreaError } from "@/lib/geo";
import { rgbaPng } from "@/lib/png";
import { crsOf } from "@/lib/server/cog";
import { maxarItem } from "@/lib/server/maxar";
import { withUpstream } from "@/lib/server/runtime";

export async function maxarPreview(id: string, signal: AbortSignal) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
  return withUpstream(async () => {
    const item = await maxarItem(id, timeout);
    const href = item?.assets.find(asset => asset.id === "visual")?.href;
    if (!href || !item?.bbox) throw new AreaError("This scene has no browse image.");
    const file = await fromUrl(href, { allowFullFile: false }, timeout);
    const native = await file.getImage();
    const crs = crsOf(native);
    if (!crs) throw new AreaError("Unknown projection.");
    const levels: GeoTIFFImage[] = [];
    const count = Math.min(32, await file.getImageCount());
    for (let i = 0; i < count; i++) {
      const image = await file.getImage(i);
      if (Math.max(image.getWidth(), image.getHeight()) <= 1200) levels.push(image);
    }
    const overview = levels.filter(im => im.getSamplesPerPixel() === 3 && im.getBitsPerSample() === 8)
      .sort((a, b) => b.getWidth() - a.getWidth())[0];
    if (!overview) throw new AreaError("This scene has no browse image.");
    const width = overview.getWidth(), height = overview.getHeight();
    const mask = levels.find(im => im.getWidth() === width && im.getHeight() === height && im.getBitsPerSample() === 1);
    const [rgb, valid] = await Promise.all([
      overview.readRGB({ interleave: true, signal: timeout }),
      mask?.readRasters({ interleave: true, signal: timeout }),
    ]);
    // Maxar overviews span the full projected raster, including masked edges.
    // Sample just the WGS84 footprint displayed by the MapLibre image source.
    const [left, bottom, right, top] = native.getBoundingBox();
    const [w, s, e, n] = item.bbox;
    const out = new Uint8Array(width * height * 4);
    let pixels = 0;
    for (let row = 0; row < height; row++) {
      const lat = n + (s - n) * (row + 0.5) / height;
      // Across a 5 km tile the scanline is linear to subpixel precision.
      const [x0, y0] = crs.forward([w, lat]);
      const [x1, y1] = crs.forward([e, lat]);
      for (let col = 0; col < width; col++) {
        const t = (col + 0.5) / width;
        const x = Math.floor((x0 + t * (x1 - x0) - left) * width / (right - left));
        const y = Math.floor((top - y0 - t * (y1 - y0)) * height / (top - bottom));
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const p = y * width + x;
        if (valid && !valid[p]) continue;
        const dest = (row * width + col) * 4;
        for (let band = 0; band < 3; band++) out[dest + band] = rgb[p * 3 + band];
        out[dest + 3] = 255;
        pixels++;
      }
    }
    if (!pixels) throw new AreaError("This scene has no browse image.");
    return new Response(new Uint8Array(rgbaPng(width, height, out)), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" },
    });
  });
}
