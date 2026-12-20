import "server-only";

import { clipFitSize, clipWindowFits } from "@/lib/clip-plan";
import { encodeSamples, planStripedGeoTiff } from "@/lib/geotiff-write";
import { AreaError } from "@/lib/geo";
import type { BandSpec, SampleKind } from "@/lib/geotiff-write";
import { writeGeoTiff } from "@/lib/geotiff-write";
import { hlsColor, hlsFilename, hlsKind, hlsStackBands, HLS_THERMAL, matchAsset, type HlsExtras } from "@/lib/hls";
import { typedSamples } from "@/lib/samples";
import { frameOf, openCog, type CogFrame } from "@/lib/server/clip-cog";
import { crsOf } from "@/lib/server/cog";
import { signPlanetaryComputer, signPlanetaryComputerMany } from "@/lib/server/runtime";
import { sceneFeature } from "@/lib/server/search";
import type { BBox } from "@/lib/types";
import type { GeoTIFFImage } from "geotiff";

const REFLECTANCE = { scale: 0.0001, offset: 0, nodata: -9999, kind: "int16" as const };
const THERMAL = { scale: 0.01, offset: 0, nodata: -9999, kind: "int16" as const };
const FMASK = { scale: 1, offset: 0, nodata: 255, kind: "uint8" as const };

type BandSpecNumbers = { scale: number; offset: number; nodata: number; kind: SampleKind };
type Grid = { width: number; height: number; originX: number; originY: number; pixelX: number; pixelY: number; epsg: number };

export async function renderHls(
  item: string,
  bbox: BBox | null,
  extras: HlsExtras,
  part: "stack" | "fmask" | "thermal",
  signal?: AbortSignal,
): Promise<{ bytes: Buffer; filename: string; stream?: ReadableStream<Uint8Array>; byteLength?: number }> {
  const kind = hlsKind(item);
  const names = part === "fmask" ? ["Fmask"] : part === "thermal" ? (kind === "L30" ? [...HLS_THERMAL] : []) : hlsStackBands(kind, extras);
  if (!clipWindowFits(2, 2, names.length)) throw new AreaError("That download is not available.");
  const opened = await openHlsBands(item, names, signal);
  const spec = part === "fmask" ? FMASK : part === "thermal" ? THERMAL : REFLECTANCE;
  if (!bbox) return streamFullHls(opened, spec, part, item, names, signal);
  const first = opened[0]!;
  const firstImage = await openSigned(first.signed, first.unsigned, signal);
  const nativeGrid = gridFromFrame(frameOf(firstImage, bbox));
  const fit = clipFitSize(nativeGrid.width, nativeGrid.height, names.length);
  if (!fit) throw new AreaError("That download is not available.");
  const grid: Grid = fit.width === nativeGrid.width && fit.height === nativeGrid.height
    ? nativeGrid
    : {
        ...nativeGrid,
        width: fit.width,
        height: fit.height,
        pixelX: nativeGrid.pixelX * (nativeGrid.width / fit.width),
        pixelY: nativeGrid.pixelY * (nativeGrid.height / fit.height),
      };
  const samples = allocSamples(grid.width * grid.height * names.length, spec.kind);
  const firstValues = (await readBand(first.signed, first.unsigned, bbox, spec, grid, signal)).values;
  copyBand(samples, firstValues, 0, names.length);
  for (let index = 1; index < opened.length; index += 1) {
    const band = opened[index]!;
    const read = await readBand(band.signed, band.unsigned, bbox, spec, grid, signal);
    copyBand(samples, read.values, index, names.length);
  }
  if (!grid || !samples) throw new AreaError("That download is not available.");
  const bands: BandSpec[] = names.map((name) => ({
    description: name,
    color: part === "stack" ? hlsColor(name) : "Undefined",
    scale: spec.scale,
    offset: spec.offset,
  }));
  const bytes = writeGeoTiff({
    samples,
    width: grid.width,
    height: grid.height,
    channels: names.length,
    kind: spec.kind,
    originX: grid.originX,
    originY: grid.originY,
    pixelX: grid.pixelX,
    pixelY: grid.pixelY,
    epsg: grid.epsg,
    nodata: spec.nodata,
    bands,
  });
  return { bytes: Buffer.from(bytes), filename: hlsFilename(item, names, true, part) };
}

async function openHlsBands(item: string, names: string[], signal?: AbortSignal) {
  const feature = await sceneFeature("hls", item, signal);
  const unsigned = names.map((name) => {
    const href = matchAsset(feature?.assets, name)?.href;
    if (!href) throw new AreaError("That download is not available.");
    return href;
  });
  const signed = await signPlanetaryComputerMany(unsigned, signal);
  return names.map((name, index) => ({ name, unsigned: unsigned[index]!, signed: signed[index]! }));
}

async function streamFullHls(
  opened: { signed: string; unsigned: string }[],
  spec: BandSpecNumbers,
  part: "stack" | "fmask" | "thermal",
  item: string,
  names: string[],
  signal?: AbortSignal,
): Promise<{ bytes: Buffer; filename: string; stream: ReadableStream<Uint8Array>; byteLength: number }> {
  const images: GeoTIFFImage[] = [];
  for (const band of opened) images.push(await openSigned(band.signed, band.unsigned, signal));
  const grid = gridFromImage(images[0]!);
  const rowsPerStrip = 128;
  const bands: BandSpec[] = names.map((name) => ({
    description: name,
    color: part === "stack" ? hlsColor(name) : "Undefined",
    scale: spec.scale,
    offset: spec.offset,
  }));
  const plan = planStripedGeoTiff({
    width: grid.width,
    height: grid.height,
    channels: names.length,
    kind: spec.kind,
    originX: grid.originX,
    originY: grid.originY,
    pixelX: grid.pixelX,
    pixelY: grid.pixelY,
    epsg: grid.epsg,
    nodata: spec.nodata,
    bands,
    rowsPerStrip,
  });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(plan.header);
        for (let row = 0; row < grid.height; row += rowsPerStrip) {
          if (signal?.aborted) throw new AreaError("That download is not available.");
          const rows = Math.min(rowsPerStrip, grid.height - row);
          const strip = allocSamples(rows * grid.width * names.length, spec.kind);
          for (let channel = 0; channel < images.length; channel += 1) {
            const values = await readStrip(images[channel]!, row, rows, grid, spec);
            copyStrip(strip, values, channel, names.length);
          }
          controller.enqueue(encodeSamples(strip, spec.kind));
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  return { bytes: Buffer.alloc(0), filename: hlsFilename(item, names, false, part), stream, byteLength: plan.totalBytes };
}

async function readBand(
  href: string,
  unsigned: string,
  bbox: BBox | null,
  spec: BandSpecNumbers,
  grid: Grid | null,
  signal?: AbortSignal,
): Promise<{ values: ArrayLike<number>; grid: Grid }> {
  let current = href;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const image = await openCog(current, signal);
      return await readImage(image, bbox, spec, grid);
    } catch (error) {
      if (error instanceof AreaError) throw error;
      if (attempt === 0) current = await signPlanetaryComputer(unsigned, signal);
      else await delay(500 * 2 ** attempt, signal);
    }
  }
  throw new AreaError("That download is not available.");
}

async function readImage(image: GeoTIFFImage, bbox: BBox | null, spec: BandSpecNumbers, grid: Grid | null): Promise<{ values: ArrayLike<number>; grid: Grid }> {
  const format = image.getSampleFormat(0);
  const bits = image.getBitsPerSample(0);
  if (!bbox) {
    const full = gridFromImage(image);
    const target = grid ?? full;
    if (!clipWindowFits(target.width, target.height, 1)) {
      throw new AreaError("That download is not available.");
    }
    const raster = await image.readRasters({
      window: [0, 0, full.width, full.height],
      width: target.width,
      height: target.height,
      resampleMethod: "nearest",
      samples: [0],
      interleave: false,
      fillValue: spec.nodata,
    });
    return { values: decode(raster, target, format, bits, spec.kind), grid: target };
  }
  const frame = frameOf(image, bbox);
  const target = grid ?? gridFromFrame(frame);
  if (!clipWindowFits(target.width, target.height, 1)) {
    throw new AreaError("That download is not available.");
  }
  const raster = await image.readRasters({
    window: [frame.left, frame.top, frame.right, frame.bottom],
    width: target.width,
    height: target.height,
    resampleMethod: "nearest",
    samples: [0],
    interleave: false,
    fillValue: spec.nodata,
  });
  return { values: decode(raster, target, format, bits, spec.kind), grid: target };
}

async function openSigned(href: string, unsigned: string, signal?: AbortSignal): Promise<GeoTIFFImage> {
  let current = href;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await openCog(current, signal);
    } catch (error) {
      if (error instanceof AreaError) throw error;
      if (attempt === 0) current = await signPlanetaryComputer(unsigned, signal);
      else await delay(500 * 2 ** attempt, signal);
    }
  }
  throw new AreaError("That download is not available.");
}

async function readStrip(image: GeoTIFFImage, row: number, rows: number, grid: Grid, spec: BandSpecNumbers): Promise<ArrayLike<number>> {
  const format = image.getSampleFormat(0);
  const bits = image.getBitsPerSample(0);
  const raster = await image.readRasters({
    window: [0, row, grid.width, row + rows],
    width: grid.width,
    height: rows,
    resampleMethod: "nearest",
    samples: [0],
    interleave: false,
    fillValue: spec.nodata,
  });
  const values = Array.isArray(raster) ? raster[0] : raster;
  if (!values || values.length !== grid.width * rows) throw new AreaError("That download is not available.");
  return typedSamples(values, format, bits, spec.kind);
}

function copyStrip(target: Int16Array | Uint16Array | Float32Array | Uint8Array, values: ArrayLike<number>, channel: number, channels: number) {
  for (let pixel = 0; pixel < values.length; pixel += 1) target[pixel * channels + channel] = values[pixel] ?? 0;
}

function decode(raster: Awaited<ReturnType<GeoTIFFImage["readRasters"]>>, grid: Grid, format: number, bits: number, kind: SampleKind): ArrayLike<number> {
  const values = Array.isArray(raster) ? raster[0] : raster;
  if (!values || values.length !== grid.width * grid.height) throw new AreaError("That download is not available.");
  return typedSamples(values, format, bits, kind);
}

function gridFromImage(image: GeoTIFFImage): Grid {
  const crs = crsOf(image);
  const extent = image.getBoundingBox();
  const width = image.getWidth();
  const height = image.getHeight();
  if (!crs || extent.length < 4 || width < 2 || height < 2) throw new AreaError("That download is not available.");
  const [minX, minY, maxX, maxY] = extent as [number, number, number, number];
  return { width, height, originX: minX, originY: maxY, pixelX: (maxX - minX) / width, pixelY: (maxY - minY) / height, epsg: crs.epsg };
}

function gridFromFrame(frame: CogFrame): Grid {
  return {
    width: frame.right - frame.left,
    height: frame.bottom - frame.top,
    originX: frame.originX,
    originY: frame.originY,
    pixelX: frame.scaleX,
    pixelY: frame.scaleY,
    epsg: frame.epsg,
  };
}

function allocSamples(count: number, kind: SampleKind): Int16Array | Uint16Array | Float32Array | Uint8Array {
  if (kind === "int16") return new Int16Array(count);
  if (kind === "uint16") return new Uint16Array(count);
  if (kind === "float32") return new Float32Array(count);
  return new Uint8Array(count);
}

function copyBand(target: Int16Array | Uint16Array | Float32Array | Uint8Array, values: ArrayLike<number>, channel: number, channels: number) {
  for (let pixel = 0; pixel < values.length; pixel += 1) target[pixel * channels + channel] = values[pixel] ?? 0;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new AreaError("That download is not available."));
      },
      { once: true },
    );
  });
}

void typedSamples;
void crsOf;
