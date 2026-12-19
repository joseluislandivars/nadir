import { expect, it, vi } from "vitest";
import { bboxPolygon } from "@/lib/geo";
import { eventHref, nearLinks, type MaxarEvent } from "@/lib/maxar";
import { searchMaxar, maxarItem } from "@/lib/server/maxar";
import { fetchJson } from "@/lib/server/runtime";
import { translate } from "@/lib/i18n";
import data from "@/data/maxar-events.json";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/runtime", () => ({ fetchJson: vi.fn() }));

const event = data.events.find(e => e.id === "Typhoon-Kalmaegi-Nov-2025") as MaxarEvent;
const manila = bboxPolygon([120.91, 14.5, 121.05, 14.66]);
const request = { geometry: manila, from: "2025-11-01", to: "2025-11-30", cloudCoverMax: 10 };
const north = [122.02, 18.62, 122.05, 18.67];
const city = [120.956, 14.552, 121.006, 14.601] as const;

it("matches Manila to the correct acquisition and ARD tile, without an event-wide fallback", async () => {
  const collection = (rel: string) => ({
    extent: { spatial: { bbox: [event.bbox, north, city] }, temporal: { interval: [["2025-11-14"]] } },
    links: [{ rel, href: "north.json" }, { rel, href: rel === "item" ? "city.json" : "manila.json" }],
  });
  vi.mocked(fetchJson).mockImplementation(async function lookup<T>(url: string): Promise<T> {
    if (url === event.collectionUrl) return collection("child") as T;
    if (url.endsWith("manila.json")) return collection("item") as T;
    if (url.endsWith("city.json")) return {
      geometry: bboxPolygon([...city]), properties: { datetime: "2025-11-14 02:17:15Z", gsd: 0.54 },
      assets: { visual: { href: "./city-visual.tif" } },
    } as T;
    throw new Error(url);
  });
  const { results, status } = await searchMaxar(request);
  expect(results).toHaveLength(1);
  const hit = results[0];
  expect(hit.bbox).toEqual(city);
  expect(hit.acquiredAt).toBe("2025-11-14T02:17:15.000Z");
  expect(hit.preview.type).toBe("image");
  expect(hit.assets[0].href).toContain("city-visual.tif");
  expect(await maxarItem(hit.itemId)).toEqual(hit);
  expect((await maxarItem(event.id))?.preview.type).toBe("none");
  expect((await searchMaxar({ ...request, to: "2025-11-12" })).results).toHaveLength(0);
  expect((await searchMaxar({ ...request, geometry: bboxPolygon([120.91,14.51,120.92,14.54]) })).results).toHaveLength(0);
  for (const lang of ["es", "pt"] as const) {
    for (const text of [hit.previewNote, hit.fullResolutionNote, status.message!, "Preview unavailable"]) {
      expect(translate(lang, text)).not.toBe(text);
    }
  }
});
it("shortlists item tiles when the collection stores one box per link", () => {
  const area = bboxPolygon([-156.69, 20.86, -156.66, 20.89]);
  const links = [
    { rel: "item", href: "north.json" },
    { rel: "item", href: "lahaina.json" },
  ];
  const north: [number, number, number, number] = [-156.70, 20.96, -156.64, 20.97];
  const lahaina: [number, number, number, number] = [-156.70, 20.83, -156.58, 20.90];
  const perItem = nearLinks({ links, extent: { spatial: { bbox: [north, lahaina] }, temporal: { interval: [] } } }, "item", area);
  expect(perItem.map((link) => link.href)).toEqual(["lahaina.json"]);
  const withCollectionBox = nearLinks({ links, extent: { spatial: { bbox: [lahaina, north, lahaina] }, temporal: { interval: [] } } }, "item", area);
  expect(withCollectionBox.map((link) => link.href)).toEqual(["lahaina.json"]);
});

it("restricts Maxar links to the indexed provider event", () => {
  for (const href of ["https://example.org/a", "../other/file.tif", "//localhost/test"]) {
    expect(() => eventHref(event, event.collectionUrl, href)).toThrow();
  }
});
