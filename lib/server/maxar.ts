import "server-only";
import index from "@/data/maxar-events.json";
import { readCached, writeCached, type Timed } from "@/lib/bounded-cache";
import { geometriesIntersect, geometryContainsPoint, validateAndCleanGeometry } from "@/lib/geo";
import { eventHref, eventsOverlapping, eventToResult, maxarScene, nearLinks, type MaxarCollection, type MaxarEvent } from "@/lib/maxar";
import { fetchJson } from "@/lib/server/runtime";
import type { ImageryResult, SearchRequest, SourceStatus } from "@/lib/types";

const events = index.events as MaxarEvent[];
const cache = new Map<string, Timed<MaxarCollection>>();
type Item = { geometry: unknown; properties: { datetime: string; gsd?: number }; assets: { visual?: { href: string } } };

async function collection(url: string, signal?: AbortSignal) {
  const hit = readCached(cache, url, Date.now(), 600000);
  if (hit) return hit;
  const value = await fetchJson<MaxarCollection>(url, { signal, redirect: "error", timeoutMs: 5000 });
  writeCached(cache, url, value, Date.now(), 64);
  return value;
}

async function scene(event: MaxarEvent, base: string, relative: string, id: string, signal?: AbortSignal) {
  const url = eventHref(event, base, relative);
  const item = await fetchJson<Item>(url, { signal, redirect: "error", timeoutMs: 5000 });
  if (!item.assets.visual?.href) return null;
  const href = eventHref(event, url, item.assets.visual.href);
  const acquired = new Date(item.properties.datetime.replace(" ", "T")).toISOString();
  return maxarScene(event, id, validateAndCleanGeometry(item.geometry), acquired, item.properties.gsd, href);
}

// Re-resolve shared IDs through the bundled event and its STAC links. Never fetch a user URL.
export async function maxarItem(id: string, signal?: AbortSignal) {
  const [key, child, tile, extra] = id.split(":");
  const event = events.find(entry => entry.id === key);
  if (!event) return null;
  if (child === undefined) return eventToResult(event);
  if (extra !== undefined || !/^\d+$/.test(child) || !/^\d+$/.test(tile)) return null;
  const root = await collection(event.collectionUrl, signal);
  const link = root.links.filter(l => l.rel === "child")[Number(child)];
  if (!link) return null;
  const url = eventHref(event, event.collectionUrl, link.href);
  const acquisition = await collection(url, signal);
  const item = acquisition.links.filter(l => l.rel === "item")[Number(tile)];
  return item ? scene(event, url, item.href, id, signal) : null;
}

export async function searchMaxar(request: SearchRequest, signal?: AbortSignal) {
  const matches = eventsOverlapping(events, request.geometry, request.from, request.to);
  const results: ImageryResult[] = [];
  const status: SourceStatus = { id: "maxar-open", status: "ok", matched: 0, returned: 0, more: false, token: null, nextPage: null, message: null };
  // Bound catalog work for broad searches. Show the closest intersecting image per acquisition.
  for (const event of matches.slice(0, 3)) {
    try {
      const root = await collection(event.collectionUrl, signal);
      const children = nearLinks(root, "child", request.geometry).slice(0, 8);
      const hits = await Promise.allSettled(children.map(async child => {
        const url = eventHref(event, event.collectionUrl, child.href);
        const acquisition = await collection(url, signal);
        const day = acquisition.extent.temporal.interval[0]?.[0]?.slice(0, 10);
        if (day && (day < request.from || day > request.to)) return null;
        for (const tile of nearLinks(acquisition, "item", request.geometry).slice(0, 12)) {
          const result = await scene(event, url, tile.href, [event.id, child.index, tile.index].join(":"), signal);
          if (!result?.footprint || !result.acquiredAt) continue;
          const date = result.acquiredAt.slice(0, 10);
          if (date < request.from || date > request.to) continue;
          if (request.match === "point" && request.point
            ? geometryContainsPoint(result.footprint, ...request.point)
            : geometriesIntersect(request.geometry, result.footprint)) return result;
        }
        return null;
      }));
      for (const hit of hits) {
        if (hit.status === "fulfilled" && hit.value) results.push(hit.value);
        if (hit.status === "rejected") status.message = "Some Maxar images could not be checked.";
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      status.message = "Some Maxar images could not be checked.";
    }
  }
  if (results.length && !status.message) status.message = "One nearby image per acquisition, up to eight per event. The cloud filter does not apply to Maxar.";
  status.matched = status.returned = results.length;
  return { results, status };
}
