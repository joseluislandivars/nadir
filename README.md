# Nadir

[Open Nadir](https://nadir.apps.grok.bot) to find satellite and aerial imagery for a place or field. Search by name or latitude and longitude, draw a rectangle, or drop a GeoJSON, KML, KMZ, or zipped shapefile onto the map.

## Try two searches

| [Irrigated fields in Nebraska](https://nadir.apps.grok.bot/?lat=40.64000&lng=-99.59000&z=12.00&bbox=-99.69000%2C40.60500%2C-99.60000%2C40.67500&from=2024-07-01&to=2024-07-31&cloud=25) | [Mississippi River near Greenville](https://nadir.apps.grok.bot/?lat=33.34500&lng=-91.07000&z=12.10&bbox=-91.15000%2C33.31000%2C-91.08000%2C33.38000&from=2024-08-01&to=2024-08-10&cloud=10) |
| --- | --- |
| [![Nadir search over irrigated fields in Nebraska showing July 2024 results by source.](docs/images/nebraska-search.png)](https://nadir.apps.grok.bot/?lat=40.64000&lng=-99.59000&z=12.00&bbox=-99.69000%2C40.60500%2C-99.60000%2C40.67500&from=2024-07-01&to=2024-07-31&cloud=25) | [![Nadir displaying the Mississippi River basemap and details for an August 7 Sentinel-2 scene.](docs/images/mississippi-details.png)](https://nadir.apps.grok.bot/?lat=33.34500&lng=-91.07000&z=12.10&bbox=-91.15000%2C33.31000%2C-91.08000%2C33.38000&from=2024-08-01&to=2024-08-10&cloud=10) |
| Compare Landsat, HLS, and Sentinel-2 for July 2024. Lower the cloud limit and watch the counts change. | Open the information icon beside the August 7, 2024 Sentinel-2 scene. Check its 10 m resolution, bands, and download options. |

Each image opens the search in Nadir. The maps show Esri World Imagery for context. The scene thumbnail contains Copernicus Sentinel data (2024).

<details>
<summary>How the cloud limit changes results</summary>


![Four simulated Sentinel-2 scenes. With a 25% cloud limit, June 8 at 12% and June 13 at 25% pass.](docs/images/cloud-filter.png)

The chart illustrates the [cloud filter](lib/view-results.ts) using simulated catalog records. With a 25% limit, June 8 and June 13 remain visible. A scene can be mostly clear while clouds obscure your field. Check the preview before downloading.

</details>

## How Nadir finds imagery

1. **Define the search.** Choose dates and a location or select **Search this area**. An area can cover up to 40,000 km² with up to 2,000 coordinates.
2. **Query the [catalogs](lib/catalog.ts).** Nadir searches Earth Search for Sentinel-2 and Microsoft Planetary Computer for Landsat, Sentinel-1 RTC radar, HLS, NAIP, and Copernicus DEM. It also checks OpenAerialMap and [Maxar Open Data events](data/maxar-events.json). For Maxar, Nadir checks individual image footprints and dates within up to three events. It previews one overlapping image per nearby acquisition, up to eight per event. Open the event catalog for the full collection.
3. **Compare scenes.** Filter by source and access, then sort by date, resolution, or cloud cover. The cloud limit starts at 40% and applies to Sentinel-2, Landsat, and HLS. Sentinel-2 uses the scene percentage. For Landsat and HLS, an available [clear-pixel estimate](lib/server/aoi-sample.ts) can refine the reading over a drawn area.
4. **Inspect and export.** Select a scene to preview it. Depending on the source, download the area, the full file, or open the provider’s page. The optional [4× upscale](lib/upscale.ts) uses SEN2SR for Sentinel-2 and Satlas for Landsat and HLS. Finer pixels are model estimates.

Copernicus Data Space, USGS EarthExplorer, PlanetScope, SkySat, commercial Maxar, and Airbus appear as **portal links**. Their listings do not represent scene matches. Favorites stay in your browser. A shared link reruns the search.

## Run locally

[Download Nadir for macOS or Windows](https://github.com/joseluislandivars/nadir/archive/refs/heads/main.zip) and extract the ZIP to a writable folder.

- **macOS** — Open Terminal and run the command below if you extracted the ZIP in Downloads. If you moved the folder, open Terminal there and run `bash start.sh`.
- **Windows** — Double-click **Start.cmd** in the extracted folder.

```sh
cd "$HOME/Downloads/nadir-main" && bash start.sh
```

Keep the terminal open while you work. Press **Ctrl+C** to stop.

The first launch needs internet access and can take several minutes. The launcher uses Node.js 24 if installed. Otherwise it downloads and verifies a copy in this folder. Reopen the same launcher to use the saved build.

**Manual setup** requires [Node.js 24](https://nodejs.org/). With nvm, run `nvm use 24` before `npm ci` in each new terminal. If needed, run `nvm install 24` first.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:3460](http://127.0.0.1:3460). Catalog searches need internet access. Run `npm test` for tests and `npm run build` for a production build.

[All four tools](https://joseluislandivars.github.io/nadir/) · Nadir, FieldYield, Parcel and Plot

## Credits

Developed by **Jose Luis Landivar Scott**. Nadir is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.

[MIT license](LICENSE) for the software. Imagery retains each provider’s terms, including CC BY-NC 4.0 for Maxar Open Data. Basemaps come from Esri, EOX Sentinel-2 cloudless, and OpenFreeMap.

## How to cite

Landivar Scott, Jose Luis. Nadir. 2026.
