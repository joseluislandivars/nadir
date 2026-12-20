import { fromArrayBuffer } from "geotiff";
import { describe, expect, it } from "vitest";
import { writeGeoTiff } from "@/lib/geotiff-write";

describe("geotiff writer", () => {
  it("round-trips signed samples, nodata, scale, and an overview", async () => {
    const samples = new Int16Array([190, 1930, -9999, 200, 210, 220, 230, 240]);
    const buffer = writeGeoTiff({
      samples,
      width: 2,
      height: 2,
      channels: 2,
      kind: "int16",
      originX: 100,
      originY: 200,
      pixelX: 10,
      pixelY: 10,
      epsg: 32614,
      nodata: -9999,
      bands: [
        { description: "Red", color: "Red", scale: 0.0001, offset: 0 },
        { description: "NIR", color: "Undefined", scale: 0.0001, offset: 0 },
      ],
    });
    const tiff = await fromArrayBuffer(buffer);
    const image = await tiff.getImage();
    expect(image.getWidth()).toBe(2);
    expect(image.getSamplesPerPixel()).toBe(2);
    expect(await tiff.getImageCount()).toBeGreaterThan(1);
    expect(image.getGDALNoData()).toBe(-9999);
    const raster = await image.readRasters({ interleave: true });
    expect(Number(raster[0])).toBe(190);
    expect(Number(raster[2])).toBe(-9999);
  });

  it("records a units tag on each band", async () => {
    const buffer = writeGeoTiff({
      samples: new Float32Array([0.2, -32768, 0.1, 0.4]),
      width: 2,
      height: 1,
      channels: 2,
      kind: "float32",
      originX: 500000,
      originY: 3000000,
      pixelX: 10,
      pixelY: 10,
      epsg: 32614,
      nodata: -32768,
      overviews: false,
      bands: [
        { description: "VV", color: "Undefined", units: "linear gamma0" },
        { description: "VH", color: "Undefined", units: "linear gamma0" },
      ],
    });
    const image = await (await fromArrayBuffer(buffer)).getImage();
    const metadata = String(await image.fileDirectory.loadValue("GDAL_METADATA"));
    expect(metadata).toContain('name="UNITS"');
    expect(metadata).toContain("linear gamma0");
    expect(metadata.match(/linear gamma0/g)).toHaveLength(2);
    expect(image.getGDALNoData()).toBe(-32768);
  });

  it("keeps 3-band overview pixels and statistics in pixel-interleaved order", async () => {
    await expectMultiBandOverview([100, 200, 300], [
      { description: "Red", color: "Red" },
      { description: "Green", color: "Green" },
      { description: "Blue", color: "Blue" },
    ]);
  });

  it("keeps 4-band overview pixels and statistics in pixel-interleaved order", async () => {
    await expectMultiBandOverview([100, 200, 300, 400], [
      { description: "Red", color: "Red" },
      { description: "Green", color: "Green" },
      { description: "Blue", color: "Blue" },
      { description: "NIR", color: "Undefined" },
    ]);
  });
});

async function expectMultiBandOverview(
  bandValues: number[],
  bands: { description: string; color: "Red" | "Green" | "Blue" | "Undefined" }[],
) {
  const width = 4;
  const height = 4;
  const channels = bandValues.length;
  const samples = new Uint16Array(width * height * channels);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      samples[pixel * channels + channel] = bandValues[channel] ?? 0;
    }
  }
  const buffer = writeGeoTiff({
    samples,
    width,
    height,
    channels,
    kind: "uint16",
    originX: 500000,
    originY: 4200000,
    pixelX: 10,
    pixelY: 10,
    epsg: 32614,
    bands,
  });
  const tiff = await fromArrayBuffer(buffer);
  expect(await tiff.getImageCount()).toBe(2);
  const full = await tiff.getImage(0);
  const overview = await tiff.getImage(1);
  expect(full.getWidth()).toBe(width);
  expect(overview.getWidth()).toBe(2);
  expect(overview.getHeight()).toBe(2);
  if (channels > 3) {
    expect(tagType(buffer, 338)).toBe(3);
    expect(Array.from(full.fileDirectory.getValue(338) as ArrayLike<number>)).toEqual(Array.from({ length: channels - 3 }, () => 0));
  }
  await expectBandPixels(full, bandValues, width * height);
  await expectBandPixels(overview, bandValues, 4);
  const metadata = String(await full.fileDirectory.loadValue("GDAL_METADATA"));
  for (let channel = 0; channel < channels; channel += 1) {
    const expected = String(bandValues[channel]);
    expect(statistic(metadata, "STATISTICS_MINIMUM", channel)).toBe(expected);
    expect(statistic(metadata, "STATISTICS_MAXIMUM", channel)).toBe(expected);
    expect(statistic(metadata, "STATISTICS_MEAN", channel)).toBe(expected);
    expect(statistic(metadata, "STATISTICS_STDDEV", channel)).toBe("0");
  }
}

async function expectBandPixels(image: Awaited<ReturnType<Awaited<ReturnType<typeof fromArrayBuffer>>["getImage"]>>, bandValues: number[], pixels: number) {
  const raster = await image.readRasters({ interleave: true });
  expect(raster.length).toBe(pixels * bandValues.length);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    for (let channel = 0; channel < bandValues.length; channel += 1) {
      expect(Number(raster[pixel * bandValues.length + channel])).toBe(bandValues[channel]);
    }
  }
}

function statistic(metadata: string, name: string, sample: number): string {
  const match = new RegExp(`<Item name="${name}" sample="${sample}"[^>]*>([^<]*)</Item>`).exec(metadata);
  return match?.[1] ?? "";
}

function tagType(buffer: ArrayBuffer, tag: number): number | null {
  const view = new DataView(buffer);
  const ifd = view.getUint32(4, true);
  const count = view.getUint16(ifd, true);
  for (let index = 0; index < count; index += 1) {
    const entry = ifd + 2 + index * 12;
    if (view.getUint16(entry, true) === tag) return view.getUint16(entry + 2, true);
  }
  return null;
}
