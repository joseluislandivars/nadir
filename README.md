# Nadir

[Open Nadir in your browser](https://nadir.apps.grok.bot) to find satellite and aerial imagery for a place or field. Search by name or latitude and longitude, draw a rectangle, or drop a GeoJSON, KML, KMZ, or zipped shapefile onto the map.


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

The count shown for each source uses the currently visible scenes after filtering. The catalog total can include scenes outside the filters or on later pages.

1. **Define the search.** Choose dates and a location or select **Search this area**. An area can cover up to 40,000 km² with up to 2,000 coordinates.
2. **Query the [catalogs](lib/catalog.ts).** Nadir searches Earth Search for Sentinel-2 and Microsoft Planetary Computer for Landsat, Sentinel-1 RTC radar, HLS, NAIP, and Copernicus DEM. It also checks OpenAerialMap and [Maxar Open Data events](data/maxar-events.json). For Maxar, Nadir checks individual image footprints and dates within up to three events. It previews one overlapping image per nearby acquisition, up to eight per event. Open the event catalog for the full collection.
3. **Compare scenes.** Filter by source and access, then sort by date, resolution, or cloud cover. The cloud limit starts at 40% and applies to Sentinel-2, Landsat, and HLS. Sentinel-2 uses the scene percentage. For Landsat and HLS, an available [clear-pixel estimate](lib/server/aoi-sample.ts) can refine the reading over a drawn area.
4. **Inspect and export.** Select a scene to preview it. Depending on the source, download the area, the full file, or open the provider’s page. For Sentinel-2 and HLS, choose **Area** or **Full scene** and open **Advanced** for extra bands. The optional [4× upscale](lib/upscale.ts) uses SEN2SR for Sentinel-2. Finer pixels are model estimates.

Copernicus Data Space, USGS EarthExplorer, PlanetScope, SkySat, commercial Maxar, and Airbus appear as **portal links**. Their listings do not represent scene matches. Favorites stay in your browser. A shared link reruns the search.

[Explore all field tools](https://joseluislandivars.github.io/field-tools/)

## 4× upscale

![Side-by-side comparison of native 10 m Sentinel-2 imagery and 4× upscaled 2.5 m output using SEN2SR.](docs/images/upscale-comparison.png)

The optional **4× upscale** downloads a GeoTIFF of the selected area with pixels four times finer on each side. It is available for Sentinel-2 only. The finer pixels are model estimates, so check them against the original before using them for measurement.

| Source | Resolution | Output bands | Area limit | Model |
| --- | --- | --- | --- | --- |
| Sentinel-2 | 10 m → 2.5 m | 10 bands, B02–B12 (reflectance) | Up to 192 source pixels per side, about 1.9 km × 1.9 km | SEN2SR (`SEN2SRLite`) |

The limits are set in [lib/upscale.ts](lib/upscale.ts). Nadir shows **Area too large for 4×** when the selected area is bigger than the limit.

## Credits

Developed by **Jose L. Landivar Scott**. Nadir is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.

[MIT license](LICENSE) for the software. Imagery retains each provider’s terms, including CC BY-NC 4.0 for Maxar Open Data. Basemaps come from Esri, EOX Sentinel-2 cloudless, and OpenFreeMap.

## Research and sources

### Papers and books

- Aybar, C., Contreras, J., Donike, S., et al. (2026). [A radiometrically and spatially consistent super-resolution framework for Sentinel-2](https://doi.org/10.1016/j.rse.2025.115222). *Remote Sensing of Environment*, 334, 115222.

  **Super-resolution.** The paper describes SEN2SR. Nadir’s optional 4× export estimates finer pixel values from the original scene.
- Claverie, M., Ju, J., Masek, J. G., et al. (2018). [The Harmonized Landsat and Sentinel-2 surface reflectance data set](https://doi.org/10.1016/j.rse.2018.09.002). *Remote Sensing of Environment*, 219, 145–161.

  **Harmonized imagery.** Background on the HLS scenes that Nadir retrieves from the catalog. NASA produces the harmonized reflectance.

### Data and software

- ESA OpenSR. [SEN2SR](https://github.com/ESAOpenSR/SEN2SR). *GitHub*, SEN2SRLite model.

  **Image processing.** Nadir uses this model for selected Sentinel-2 areas, subject to the [export limits](lib/upscale.ts).
- Element 84. [Earth Search](https://earth-search.aws.element84.com/v1). *Earth Search*, STAC API v1.

  **Sentinel-2.** Nadir searches scene footprints and metadata through this catalog.
- Microsoft. [Planetary Computer data catalog](https://planetarycomputer.microsoft.com/catalog). *Microsoft Planetary Computer*.

  **Additional imagery.** Nadir’s [catalog search](lib/catalog.ts) uses this service for Landsat, Sentinel-1 RTC, HLS, NAIP and Copernicus DEM.

## How to cite

Jose L. Landivar Scott (2026). *Nadir* ([v1.0.0](https://github.com/joseluislandivars/nadir/releases/tag/v1.0.0)).

## Support

- **Stars:** If you find this tool useful, please click the ⭐ **Star** button at the top of this GitHub page!
