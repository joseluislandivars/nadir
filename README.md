# Nadir

[Open Nadir](https://nadir.apps.grok.bot) to find satellite and aerial imagery for a place or field. Search by name or latitude and longitude, draw a rectangle, or drop a GeoJSON, KML, KMZ, or zipped shapefile onto the map.

## Example output

![Four simulated Sentinel-2 scenes. With a 25% cloud limit, June 8 at 12% and June 13 at 25% pass.](docs/images/cloud-filter.png)

The chart illustrates the [cloud filter](lib/view-results.ts) using simulated catalog records. With a 25% limit, June 8 and June 13 remain visible. A scene can be mostly clear while clouds obscure your field. Check the preview before downloading.

## How Nadir finds imagery

1. **Define the search.** Choose dates and a location or select **Search this area**. An area can cover up to 40,000 km² with up to 2,000 coordinates.
2. **Query the [catalogs](lib/catalog.ts).** Nadir searches Earth Search for Sentinel-2 and Microsoft Planetary Computer for Landsat, Sentinel-1 RTC radar, HLS, NAIP, and Copernicus DEM. It also checks OpenAerialMap and a [snapshot of Maxar Open Data events](data/maxar-events.json).
3. **Compare scenes.** Filter by source and access, then sort by date, resolution, or cloud cover. The cloud limit starts at 40% and applies to Sentinel-2, Landsat, and HLS. Sentinel-2 uses the scene percentage. For Landsat and HLS, an available [clear-pixel estimate](lib/server/aoi-sample.ts) can refine the reading over a drawn area.
4. **Inspect and export.** Select a scene to preview it. Depending on the source, download the area, the full file, or open the provider’s page. The optional [4× upscale](lib/upscale.ts) uses SEN2SR for Sentinel-2 and Satlas for Landsat and HLS. Finer pixels are model estimates.

Copernicus Data Space, USGS EarthExplorer, PlanetScope, SkySat, commercial Maxar, and Airbus appear as **portal links**. Their listings do not represent scene matches. Favorites stay in your browser. A shared link reruns the search.

## Run locally

```sh
npm ci
npm run dev
```

Open [127.0.0.1:3457](http://127.0.0.1:3457). Catalog searches need internet access. Run `npm test` for tests and `npm run build` for a production build.

## Credits

Developed by **Jose Luis Landivar Scott**. Nadir is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.

[MIT license](LICENSE) for the software. Imagery retains each provider’s terms, including CC BY-NC 4.0 for Maxar Open Data. Basemaps come from Esri, EOX Sentinel-2 cloudless, and OpenFreeMap.

## How to cite

Landivar Scott, Jose Luis. Nadir. 2026.
