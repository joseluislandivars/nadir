import "server-only";

import proj4 from "proj4";
import { boaOffset, CLIP_MAX_EDGE, clipFitSize, clipWindowFits, hlsAreaBands, landsatAreaBands, landsatFullSceneBands, s2ReflectanceBands, type ClipBand } from "@/lib/clip-plan";
import { bilinear, fitAffine, invertAffine, projectedGrid, utmEpsg, type Gcp } from "@/lib/gcp";
import { encodeSamples, planStripedGeoTiff, writeGeoTiff, type BandSpec, type SampleKind } from "@/lib/geotiff-write";
import { AreaError } from "@/lib/geo";
import type { BBox } from "@/lib/types";
import { frameOf, gdalFacts, kindOf, NoAffineError, openCog } from "@/lib/server/clip-cog";
import { crsOf } from "@/lib/server/cog";
import { itemProperties, sentinel1GrdHref, signedAsset } from "@/lib/server/search";
import type { GeoTIFFImage } from "geotiff";

const MAX_EDGE = CLIP_MAX_EDGE;

export async function clipReflectance(item: string, bbox: BBox, edges: boolean, scl: boolean, signal?: AbortSignal): Promise<ArrayBuffer> {
  const properties = await itemProperties("sentinel-2", item, signal);
  const offset = boaOffset(typeof properties["s2:processing_baseline"] === "string" || typeof properties["s2:processing_baseline"] === "number" ? String(properties["s2:processing_baseline"]) : undefined);
  return clipNamedBands("sentinel-2", item, s2ReflectanceBands(edges, scl, offset), bbox, signal, { nodata: 0, preferPlan: true });
}

/** Full Sentinel-2 L2A stack, streamed so a 10 m tile does not have to fit in memory. */
export async function streamReflectance(
  item: string,
  edges: boolean,
  scl: boolean,
  signal?: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; byteLength: number; filename: string }> {
  const properties = await itemProperties("sentinel-2", item, signal);
  const offset = boaOffset(typeof properties["s2:processing_baseline"] === "string" || typeof properties["s2:processing_baseline"] === "number" ? String(properties["s2:processing_baseline"]) : undefined);
  const bands = s2ReflectanceBands(edges, scl, offset);
  const extra = `${edges ? "-edges" : ""}${scl ? "-scl" : ""}`;
  const stem = item.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(0, 80) || "scene";
  return streamBandStack("sentinel-2", item, bands, signal, { nodata: 0, preferPlan: true, filename: `${stem}-reflectance${extra}.tif` });
}

/** Full Landsat stack, same bands and order as the area clip, streamed so the scene does not have to fit in memory. */
export async function streamLandsat(
  item: string,
  signal?: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; byteLength: number; filename: string }> {
  const stem = item.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(0, 80) || "scene";
  return streamBandStack("landsat", item, landsatFullSceneBands(), signal, { nodata: 0, preferPlan: false, filename: `${stem}-stack.tif` });
}

async function streamBandStack(
  source: string,
  item: string,
  bands: ClipBand[],
  signal: AbortSignal | undefined,
  options: { nodata: number; preferPlan: boolean; filename: string },
): Promise<{ stream: ReadableStream<Uint8Array>; byteLength: number; filename: string }> {
  const opened: { band: ClipBand; image: GeoTIFFImage }[] = [];
  for (const band of bands) {
    const href = await signedAsset(source, item, band.asset, signal);
    if (!href) throw new AreaError("That download is not available.");
    opened.push({ band, image: await openCog(href, signal) });
  }
  const reference = opened.reduce((best, entry) => (entry.image.getWidth() * entry.image.getHeight() > best.image.getWidth() * best.image.getHeight() ? entry : best));
  const grid = fullGrid(reference.image);
  const kinds = opened.map((entry) => kindOf(entry.image, []));
  const kind = widest(kinds);
  const rowsPerStrip = 64;
  const specs: BandSpec[] = [];
  for (const entry of opened) {
    const facts = await gdalFacts(entry.image);
    specs.push({
      description: entry.band.description,
      color: entry.band.color,
      scale: options.preferPlan ? entry.band.scale : (facts.scale ?? entry.band.scale),
      offset: options.preferPlan ? entry.band.offset : (facts.offset ?? entry.band.offset),
    });
  }
  const plan = planStripedGeoTiff({
    width: grid.width,
    height: grid.height,
    channels: opened.length,
    kind,
    originX: grid.originX,
    originY: grid.originY,
    pixelX: grid.pixelX,
    pixelY: grid.pixelY,
    epsg: grid.epsg,
    nodata: options.nodata,
    bands: specs,
    rowsPerStrip,
  });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(plan.header);
        for (let row = 0; row < grid.height; row += rowsPerStrip) {
          if (signal?.aborted) throw new AreaError("That download is not available.");
          const rows = Math.min(rowsPerStrip, grid.height - row);
          const strip = allocSamples(rows * grid.width * opened.length, kind);
          for (let channel = 0; channel < opened.length; channel += 1) {
            const entry = opened[channel];
            if (!entry) continue;
            const values = await readFullStrip(entry.image, grid.width, grid.height, row, rows, entry.band.resample);
            copyBand(strip, values, channel, opened.length);
          }
          controller.enqueue(encodeSamples(strip, kind));
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  return { stream, byteLength: plan.totalBytes, filename: options.filename };
}

function fullGrid(image: GeoTIFFImage): { width: number; height: number; originX: number; originY: number; pixelX: number; pixelY: number; epsg: number } {
  const crs = crsOf(image);
  const extent = image.getBoundingBox();
  const width = image.getWidth();
  const height = image.getHeight();
  if (!crs || extent.length < 4 || width < 2 || height < 2) throw new AreaError("That download is not available.");
  const [minX, minY, maxX, maxY] = extent as [number, number, number, number];
  return { width, height, originX: minX, originY: maxY, pixelX: (maxX - minX) / width, pixelY: (maxY - minY) / height, epsg: crs.epsg };
}

async function readFullStrip(
  image: GeoTIFFImage,
  width: number,
  height: number,
  row: number,
  rows: number,
  resample: "bilinear" | "nearest",
): Promise<ArrayLike<number>> {
  const sourceWidth = image.getWidth();
  const sourceHeight = image.getHeight();
  const same = sourceWidth === width && sourceHeight === height;
  const top = same ? row : Math.floor((row * sourceHeight) / height);
  const bottom = same ? row + rows : Math.min(sourceHeight, Math.max(top + 1, Math.ceil(((row + rows) * sourceHeight) / height)));
  const raster = await image.readRasters({
    window: [0, top, sourceWidth, bottom],
    ...(same ? {} : { width, height: rows, resampleMethod: resample }),
    samples: [0],
    interleave: false,
    fillValue: 0,
  });
  const values = Array.isArray(raster) ? raster[0] : raster;
  if (!values || values.length !== width * rows) throw new AreaError("That download is not available.");
  return values;
}

export async function clipHlsArea(item: string, bbox: BBox, signal?: AbortSignal): Promise<ArrayBuffer> {
  return clipNamedBands("hls", item, hlsAreaBands(item), bbox, signal, { nodata: -9999 });
}

export async function clipLandsatArea(item: string, bbox: BBox, signal?: AbortSignal): Promise<ArrayBuffer> {
  return clipNamedBands("landsat", item, landsatAreaBands(), bbox, signal, { nodata: 0 });
}

export async function clipSentinel1Area(item: string, bbox: BBox, signal?: AbortSignal): Promise<ArrayBuffer> {
  const bands: ClipBand[] = [
    { asset: "vv", description: "VV", color: "Undefined", resample: "bilinear", scale: 1, offset: 0, units: "linear gamma0" },
    { asset: "vh", description: "VH", color: "Undefined", resample: "bilinear", scale: 1, offset: 0, units: "linear gamma0" },
  ];
  try {
    return await clipNamedBands("sentinel-1", item, bands, bbox, signal, { nodata: "nan" });
  } catch (error) {
    if (!(error instanceof NoAffineError)) throw error;
    return warpGroundRange(item, bbox, signal);
  }
}

async function clipNamedBands(
  source: string,
  item: string,
  bands: ClipBand[],
  bbox: BBox,
  signal: AbortSignal | undefined,
  options: { nodata: number | "nan"; preferPlan?: boolean },
): Promise<ArrayBuffer> {
  if (!clipWindowFits(2, 2, bands.length)) throw new AreaError("That download is not available.");
  const opened = [];
  for (const band of bands) {
    const href = await signedAsset(source, item, band.asset, signal);
    if (!href) throw new AreaError("That download is not available.");
    opened.push({ band, image: await openCog(href, signal) });
  }
  const frames = opened.map((entry) => ({ ...entry, frame: frameOf(entry.image, bbox) }));
  const reference = frames.reduce((best, entry) => {
    const area = (entry.frame.right - entry.frame.left) * (entry.frame.bottom - entry.frame.top);
    const bestArea = (best.frame.right - best.frame.left) * (best.frame.bottom - best.frame.top);
    return area > bestArea ? entry : best;
  });
  const nativeWidth = reference.frame.right - reference.frame.left;
  const nativeHeight = reference.frame.bottom - reference.frame.top;
  const fit = clipFitSize(nativeWidth, nativeHeight, frames.length);
  if (!fit) throw new AreaError("That download is not available.");
  const width = fit.width;
  const height = fit.height;
  const kind = widest(frames.map((entry) => kindOf(entry.image, [])));
  const samples = allocSamples(width * height * frames.length, kind);
  const bandMeta: { scale?: number; offset?: number }[] = [];
  for (let channel = 0; channel < frames.length; channel += 1) {
    const entry = frames[channel];
    if (!entry) continue;
    const nativeWidth = entry.frame.right - entry.frame.left;
    const nativeHeight = entry.frame.bottom - entry.frame.top;
    const raster = await entry.image.readRasters({
      window: [entry.frame.left, entry.frame.top, entry.frame.right, entry.frame.bottom],
      ...(nativeWidth === width && nativeHeight === height ? {} : { width, height, resampleMethod: entry.band.resample }),
      samples: [0],
      interleave: false,
      fillValue: typeof options.nodata === "number" ? options.nodata : 0,
    });
    const values = Array.isArray(raster) ? raster[0] : raster;
    if (!values || values.length !== width * height) throw new AreaError("That download is not available.");
    copyBand(samples, values, channel, frames.length);
    const facts = await gdalFacts(entry.image);
    bandMeta.push({
      scale: options.preferPlan ? entry.band.scale : (facts.scale ?? entry.band.scale),
      offset: options.preferPlan ? entry.band.offset : (facts.offset ?? entry.band.offset),
    });
  }
  const nodata = options.nodata;
  return writeGeoTiff({
    samples,
    width,
    height,
    channels: frames.length,
    kind,
    originX: reference.frame.originX,
    originY: reference.frame.originY,
    pixelX: reference.frame.scaleX * (nativeWidth / width),
    pixelY: reference.frame.scaleY * (nativeHeight / height),
    epsg: reference.frame.epsg,
    nodata,
    bands: frames.map((entry, index) => ({
      description: entry.band.description,
      color: entry.band.color,
      scale: bandMeta[index]?.scale,
      offset: bandMeta[index]?.offset,
      ...(entry.band.units ? { units: entry.band.units } : {}),
    })),
  });
}

async function warpGroundRange(item: string, bbox: BBox, signal?: AbortSignal): Promise<ArrayBuffer> {
  const grid = gridFor(bbox);
  if (!clipWindowFits(grid.width, grid.height, 2)) throw new AreaError("That download is not available.");
  const vv = await sentinel1GrdHref(item, "vv", signal);
  const vh = await sentinel1GrdHref(item, "vh", signal);
  if (!vv || !vh) throw new AreaError("That download is not available.");
  const samples = new Float32Array(grid.width * grid.height * 2);
  const left = await warpHref(vv, grid, signal);
  for (let index = 0; index < left.length; index += 1) samples[index * 2] = left[index] ?? 0;
  const right = await warpHref(vh, grid, signal);
  for (let index = 0; index < right.length; index += 1) samples[index * 2 + 1] = right[index] ?? 0;
  return writeGeoTiff({
    samples,
    width: grid.width,
    height: grid.height,
    channels: 2,
    kind: "float32",
    originX: grid.originX,
    originY: grid.originY,
    pixelX: grid.pixel,
    pixelY: grid.pixel,
    epsg: grid.epsg,
    nodata: 0,
    description: "GRD warped from GCPs to UTM 10 m",
    bands: [
      { description: "VV", color: "Undefined", units: "linear gamma0" },
      { description: "VH", color: "Undefined", units: "linear gamma0" },
    ],
  });
}

function gridFor(bbox: BBox) {
  const [west, south, east, north] = bbox;
  const epsg = utmEpsg((west + east) / 2, (south + north) / 2);
  const code = `EPSG:${epsg}`;
  if (!proj4.defs(code)) proj4.defs(code, utmDefinition(epsg));
  const forward = proj4("EPSG:4326", code).forward;
  const corners = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
  ].map((lnglat) => {
    const point = forward(lnglat);
    return { x: point[0] ?? 0, y: point[1] ?? 0 };
  });
  let meters = 10;
  let grid = projectedGrid(corners, meters, MAX_EDGE);
  while (!grid && meters < 10_000) {
    meters *= 2;
    grid = projectedGrid(corners, meters, MAX_EDGE);
  }
  if (!grid || !clipWindowFits(grid.width, grid.height, 2)) throw new AreaError("That download is not available.");
  return { ...grid, epsg };
}

async function warpHref(
  href: string,
  grid: { originX: number; originY: number; pixel: number; width: number; height: number; epsg: number },
  signal?: AbortSignal,
): Promise<Float32Array> {
  const image = await openCog(href, signal);
  const ties = await image.getTiePoints();
  const code = `EPSG:${grid.epsg}`;
  const project = proj4("EPSG:4326", code).forward;
  const points: Gcp[] = [];
  for (const tie of ties) {
    const geographic = Math.abs(tie.x) <= 180 && Math.abs(tie.y) <= 90;
    const projected = geographic ? project([tie.x, tie.y]) : [tie.x, tie.y];
    points.push({ i: tie.i, j: tie.j, x: projected[0] ?? 0, y: projected[1] ?? 0 });
  }
  const affine = fitAffine(points);
  if (!affine) throw new AreaError("That download is not available.");
  const corners = [
    invertAffine(affine, grid.originX, grid.originY),
    invertAffine(affine, grid.originX + grid.width * grid.pixel, grid.originY),
    invertAffine(affine, grid.originX, grid.originY - grid.height * grid.pixel),
    invertAffine(affine, grid.originX + grid.width * grid.pixel, grid.originY - grid.height * grid.pixel),
  ].filter((corner): corner is { i: number; j: number } => corner != null);
  if (corners.length < 4) throw new AreaError("That download is not available.");
  const fullWidth = image.getWidth();
  const fullHeight = image.getHeight();
  const left = clamp(Math.floor(Math.min(...corners.map((corner) => corner.i))) - 2, 0, fullWidth - 1);
  const right = clamp(Math.ceil(Math.max(...corners.map((corner) => corner.i))) + 2, left + 1, fullWidth);
  const top = clamp(Math.floor(Math.min(...corners.map((corner) => corner.j))) - 2, 0, fullHeight - 1);
  const bottom = clamp(Math.ceil(Math.max(...corners.map((corner) => corner.j))) + 2, top + 1, fullHeight);
  const nativeWidth = right - left;
  const nativeHeight = bottom - top;
  const fit = clipFitSize(nativeWidth, nativeHeight, 1);
  if (!fit) throw new AreaError("That download is not available.");
  const raster = await image.readRasters({
    window: [left, top, right, bottom],
    ...(fit.width === nativeWidth && fit.height === nativeHeight ? {} : { width: fit.width, height: fit.height, resampleMethod: "bilinear" }),
    samples: [0],
    interleave: false,
    fillValue: 0,
  });
  const band = Array.isArray(raster) ? raster[0] : raster;
  const windowWidth = fit.width;
  const windowHeight = fit.height;
  if (!band || band.length !== windowWidth * windowHeight) throw new AreaError("That download is not available.");
  const out = new Float32Array(grid.width * grid.height);
  for (let row = 0; row < grid.height; row += 1) {
    for (let col = 0; col < grid.width; col += 1) {
      const x = grid.originX + (col + 0.5) * grid.pixel;
      const y = grid.originY - (row + 0.5) * grid.pixel;
      const pixel = invertAffine(affine, x, y);
      const sampleI = pixel ? ((pixel.i - left) * windowWidth) / nativeWidth : 0;
      const sampleJ = pixel ? ((pixel.j - top) * windowHeight) / nativeHeight : 0;
      out[row * grid.width + col] = pixel ? bilinear(band, windowWidth, windowHeight, sampleI, sampleJ, 0) : 0;
    }
  }
  return out;
}

function widest(kinds: SampleKind[]): SampleKind {
  if (kinds.includes("float32")) return "float32";
  if (kinds.includes("int16")) return "int16";
  if (kinds.includes("uint16")) return "uint16";
  return "uint8";
}

function allocSamples(count: number, kind: SampleKind): Float32Array | Int16Array | Uint16Array | Uint8Array {
  if (kind === "float32") return new Float32Array(count);
  if (kind === "int16") return new Int16Array(count);
  if (kind === "uint16") return new Uint16Array(count);
  return new Uint8Array(count);
}

function copyBand(target: ArrayLike<number> & { [index: number]: number }, values: ArrayLike<number>, channel: number, channels: number) {
  for (let pixel = 0; pixel < values.length; pixel += 1) target[pixel * channels + channel] = values[pixel] ?? 0;
}

function utmDefinition(epsg: number): string {
  const south = epsg >= 32700;
  const zone = south ? epsg - 32700 : epsg - 32600;
  return `+proj=utm +zone=${zone}${south ? " +south" : ""} +datum=WGS84 +units=m +no_defs`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
