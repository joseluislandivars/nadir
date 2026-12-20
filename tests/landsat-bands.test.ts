import { describe, expect, it } from "vitest";
import { landsatAreaBands, landsatFullSceneBands, s2ReflectanceBands } from "@/lib/clip-plan";
import { landsatReflectanceFilename } from "@/lib/download";
import { hlsStackBands, emptyHlsExtras } from "@/lib/hls";

describe("Landsat stack bands", () => {
  it("uses the same bands and order for the area clip and the full scene", () => {
    const area = landsatAreaBands();
    const full = landsatFullSceneBands();
    expect(full.map((band) => band.asset)).toEqual(area.map((band) => band.asset));
    expect(full.map((band) => band.description)).toEqual(area.map((band) => band.description));
    expect(area.map((band) => band.asset)).toEqual(["red", "green", "blue", "nir08"]);
    expect(area.map((band) => band.description)).toEqual(["Red", "Green", "Blue", "NIR"]);
    expect(area).toHaveLength(4);
    expect(landsatReflectanceFilename("LC08_L2SP_044034_20240820_02_T1", true)).toBe("LC08_L2SP_044034_20240820_02_T1-reflectance-area.tif");
    expect(landsatReflectanceFilename("LC08_L2SP_044034_20240820_02_T1", false)).toBe("LC08_L2SP_044034_20240820_02_T1-reflectance.tif");
  });
});

describe("other area and full-scene stacks", () => {
  it("keeps Sentinel-2 reflectance and HLS stacks on one band list", () => {
    expect(s2ReflectanceBands(false, false, 0).map((band) => band.description)).toEqual(["B4", "B3", "B2", "B8"]);
    expect(s2ReflectanceBands(true, true, 0).map((band) => band.asset)).toEqual([
      "red",
      "green",
      "blue",
      "nir",
      "rededge1",
      "rededge2",
      "rededge3",
      "nir08",
      "swir16",
      "swir22",
      "scl",
    ]);
    const extras = { ...emptyHlsExtras(), coastal: true, cirrus: true };
    expect(hlsStackBands("L30", extras)).toEqual(["B01", "B02", "B03", "B04", "B05", "B06", "B07", "B09"]);
    expect(hlsStackBands("S30", { ...emptyHlsExtras(), coastal: true, rededge: true, vapor: true, cirrus: true })).toEqual([
      "B01",
      "B02",
      "B03",
      "B04",
      "B05",
      "B06",
      "B07",
      "B08",
      "B8A",
      "B09",
      "B10",
      "B11",
      "B12",
    ]);
  });
});
