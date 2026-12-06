# Build ten California breaks from open data

You can build a breaking-wave model for all ten breaks from free, open data, with one important limit. **No open dataset maps the 0–10 m surf zone well at any break except near Swami's and Blacks.** The offshore reef and shelf are well covered. NOAA's ~3 m CUDEM topobathy tiles appear to cover the three Northern/Central California breaks (Mavericks, Ocean Beach, Steamer Lane). USGS CoNED's 1 m topobathy model covers everything from Point Conception to Mexico, including Rincon, C Street, Malibu, Huntington, Trestles, Swami's and Blacks. The California Seafloor Mapping Program (CSMP) adds 2 m multibeam (ship sonar) from about 10 m depth outward. The shallowest band, however, is mostly filled with NOS soundings from 1967 and 2013. Only the Scripps beach-profile surveys near Swami's and Blacks give repeated, measured surf-zone depths.

For modeling, the practical route is to prototype in the browser with **Celeris-WebGPU**. It is a free Boussinesq wave model with a built-in breaking scheme, it accepts swell-spectrum input, and it ships a Mavericks preset. You would then precompute roughly 100–450 swell × period × direction × tide scenarios into small JSON/PNG files that a 3D viewer interpolates between. CFD can resolve a curling lip, but it is far too expensive to run per scenario; a barrel shape is better faked from a "breaker intensity" number. For live data, Open-Meteo and NOAA's tide and NWS APIs are free and almost certainly callable from a browser. NDBC and probably CDIP need a small GitHub Action or Cloudflare Worker in between.

Several pieces in this report are unverified, because the research sandbox could not reach NOAA and CDIP servers directly. These are the CUDEM tile IDs, every MOP point ID, most CDIP-to-NDBC buoy pairings, a few tide stations, and all CORS behavior. Each one is flagged where it appears.

## Offshore bathymetry is solved; the surf zone is not

**NorCal and Central Coast: CUDEM tiles cover three breaks.** NOAA's CUDEM 1/9 arc-second product is a ~3 m seamless land-and-sea elevation grid. It is cut into 0.25° tiles, in NAVD88 meters (vertical) and NAD83 (horizontal). You can get it as NetCDF via THREDDS, as GeoTIFF bulk downloads, or through the Digital Coast viewer ([data.gov CUDEM record](https://catalog.data.gov/dataset/continuously-updated-digital-elevation-model-cudem-1-9-arc-second-resolution-bathymetric-t)). The vintage is the year in the file name, not the catalog date. The California folder of its STAC index lists only tiles between about 36.75° and 38.25° N, from **2022 (SF/San Mateo) and 2023 (Monterey Bay)** ([NOAA OCM STAC, CA](https://coast.noaa.gov/htdata/raster2/elevation/NCEI_ninth_Topobathy_2014_8483/stac/CA)).

The two research passes counted 28 and 30 tiles in that folder and disagreed slightly on the 2023 range. Treat the listing itself as solid and the count as approximate. One researcher also noted the listing may have been a cached copy, so a newer SoCal release cannot be ruled out.

⚠️ **Unverified: tile assignments.** The tile IDs below were worked out from the naming pattern (the name encodes the tile's northwest corner), not read from the tiles' bounding boxes. Open each tile's STAC JSON and check its bbox before you download.

| Break | Likely CUDEM tiles |
|---|---|
| Mavericks | ncei19_n37x50_w122x75_2022v1, plus n37x50_w122x50 (the break is about 100 m from the tile edge) |
| Ocean Beach (sits on a tile seam) | n38x00_w122x75, n37x75_w122x75 and n38x00_w122x50 |
| Steamer Lane | ncei19_n37x00_w122x25_2023v1 |

**SoCal: CoNED 1 m is the base layer for all seven southern breaks.** The USGS CoNED Southern California topobathy model covers Point Conception to Mexico at 1 m. It merges 49 lidar, sonar and hydrographic sources (topography 2005–2014, bathymetry 1930–2014) in NAVD88, with a land error of 0.16 m RMSE. It is CC0 (no restrictions) and is downloadable from Digital Coast ID 8658 or an S3 bucket ([NOAA InPort 55359](https://www.fisheries.noaa.gov/inport/item/55359); [USGS data page](https://www.usgs.gov/data/topobathymetric-model-southern-coast-california-and-channel-islands-1930-2014)). Sister CoNED models exist for the Central Coast and Northern California. Their resolution and formats were not read ([InPort 62987](https://fisheries.noaa.gov/inport/item/62987)).

Older, coarser NCEI coastal DEMs also exist for Santa Monica and San Diego at 1/3 arc-second, about 10 m ([Santa Monica DEM](https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ngdc.mgg.dem:663/html); [San Diego DEM](https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ngdc.mgg.dem:3543/html)).

**CSMP multibeam sharpens the reefs.** CSMP 2 m multibeam (ship-sonar) surveys give sharper reef detail than the merged models.

| CSMP block | Covers | What the sources say |
|---|---|---|
| Offshore Half Moon Bay | Mavericks | Surveyed 2006–2007. GeoTIFF in UTM 10N / NAVD88. Starts at about the 10 m depth line ([USGS metadata](https://pubs.usgs.gov/ds/781/OffshoreHalfMoonBay/metadata/Bathymetry_OffshoreHalfMoonBay_metadata.html)). |
| Offshore Santa Cruz | Steamer Lane | Published ([data catalog](https://cmgds.marine.usgs.gov/data/csmp/OffshoreSantaCruz/data_catalog_OffshoreSantaCruz.html)). Survey years not confirmed. |
| Offshore Ventura | C Street | 41 MB float GeoTIFF ([data catalog](https://pubs.usgs.gov/ds/781/OffshoreVentura/data_catalog_OffshoreVentura.html)). Survey years and nearshore limit not stated. Whether it reaches Rincon, or Rincon falls in the Offshore Carpinteria block instead, was not checked. |

Steamer Lane also has a USGS seafloor map of Lighthouse Point with colored depths from about **2 m to 25 m**. That is unusually shallow and shows the "complex bedrock ridges" that make the surf ([Storlazzi et al. 2013](https://www.usgs.gov/publications/seafloor-lighthouse-point-park-santa-cruz-california)).

**The surf zone is the "white ribbon" gap.** Every source points to the same shallow gap. Lidar fails in turbid surf, and survey boats cannot work there. CoNED says its "nearshore void zone" was filled with **NOS surveys from 1967 and 2013** ([InPort 55359](https://www.fisheries.noaa.gov/inport/item/55359)). In practice, the depths where waves actually break at Malibu, Huntington, Trestles, Rincon and C Street rest on old, sparse soundings.

**Measured surf-zone data near Swami's and Blacks.** The Scripps CPG beach surveys fix this gap for the San Diego breaks. They cover Torrey Pines and Cardiff/Solana out to 8 m depth, with profiles every 100 m alongshore at 5 m cross-shore spacing. Full surveys ran roughly quarterly from 2001 to 2016. The data are open as NetCDF on Dryad ([Ludka et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6715754); [Dryad](https://datadryad.org/stash/dataset/doi:10.5061/dryad.n5qb383)). Blacks sits just south of the Torrey Pines reach and Swami's just north of Cardiff, so check whether the transects actually reach each break.

**Seasonal sand change.** Those same surveys document a seasonal pattern. Sand moves offshore and south in winter and returns onshore and north in summer, with major erosion in the El Niño winters of 2009/10 and 2015/16 ([Ludka et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6715754)). A single static grid will therefore be wrong by season at Huntington and the sandy parts of Malibu, Trestles, Rincon and C Street.

**Ocean Beach is the worst case.** Its ebb-tidal delta has shrunk as sediment supply from SF Bay fell, which changed how waves focus along the beach. Scour around a sewage outfall also creates a depression that lowers wave heights at the South Ocean Beach erosion hot spot ([Barnard, Hansen & Erikson 2012](https://www.usgs.gov/publications/synthesis-study-erosion-hot-spot-ocean-beach-california)).

**Stable reefs still need nearshore fill.** The rock reefs at Mavericks and Steamer Lane barely move, but they still need surf-zone fill.

**Not yet researched.** NOAA's 2013 Coastal California TopoBathy Merge and the USACE/JALBTCX lidar flights were not checked. Look them up in the Digital Coast Data Access Viewer before settling on a source.

## Ocean Beach is well studied; most breaks have no wave-model paper

| Break | Published work found | Status |
|---|---|---|
| Ocean Beach | USGS program by Barnard, Hansen, Erikson and colleagues: several numerical models, two surf-zone hydrodynamic experiments and four nearshore wave/current experiments ([Barnard et al. 2012](https://www.usgs.gov/publications/synthesis-study-erosion-hot-spot-ocean-beach-california)); 2004–2021 shoreline data release ([USGS](https://www.usgs.gov/data/shoreline-data-ocean-beach-san-francisco-california-2004-2021)) | Best validation resource of the ten |
| Blacks | NCEX submarine-canyon study: waves drop about **5× in height across Scripps Canyon in under one wavelength**, energy is trapped on the canyon rim, and the trapping threshold for 15 s swell is about 38°. Modeled on a 4 m bathymetry grid ([Magne et al. 2007](https://ar5iv.labs.arxiv.org/html/physics/0608178)) | Peer-reviewed |
| Mavericks | 2007 CSUMB/USGS sonar-plus-lidar mapping, which revealed the shallow reef and San Gregorio fault segments ([NOAA Sanctuaries](https://sanctuaries.noaa.gov/news/press/2007/pr041607.html)) | No peer-reviewed wave-focusing paper found |
| Lower Trestles | Feddersen's funwaveC page says the model "has been used to simulate wave quality at Lower Trestles", with videos of directionally spread SW swell breaking there ([falk.ucsd.edu](https://falk.ucsd.edu/funwaveC.html)) | Strongest precedent for this project, but no journal paper found |
| Huntington | HB06 surf-zone experiment by Scripps/Feddersen ([Scripps news](https://scripps.ucsd.edu/news/field-experiments-validate-new-method-tracking-beach-pollutants)) | Details unverified |
| Steamer Lane | USGS seafloor map product (Storlazzi et al. 2013) | No wave-model study found |
| C Street | Coastal Commission and managed-retreat documents only ([Climate.gov](https://www.climate.gov/news-features/climate-case-studies/restoring-surfers-point)) | No wave-model study found |
| Swami's | Encinitas sand-replenishment documents only | No wave-model study found |
| Malibu | Inclusion in a 2026 *Climatic Change* risk study of 57 breaks ([Inside Climate News](https://insideclimatenews.org/news/27092026/malibu-surf-breaks-vulnerable-to-climate-change/)) | No wave-model study found |
| Rincon | CEQA documents for nearby projects only | No wave-model study found |

For seven of the ten breaks, validation will come from CDIP buoys, the CDIP MOP nearshore model and surf-cam photos, not from a published model. This gap is also an opportunity: modeling those breaks is largely unclaimed ground.

## Station pairings: CDIP and the MOP model are the backbone

**What CDIP and MOP provide.** CDIP's MOP model gives wave estimates every **100 m alongshore at 10 m depth** along the whole California coast. It is initialized from deep-water buoys, and San Diego point IDs use a D#### prefix: Torrey Pines is D0520–D0598 and Cardiff/Solana is D0638–D0682 ([Ludka et al., eScholarship](https://escholarship.org/content/qt0cp9087z/qt0cp9087z.pdf?t=qamiwp)). The CDIP data server holds one file per MOP point (`<ID>_nowcast.nc`, `_forecast.nc`, `_hindcast.nc`, `_ecmwf_fc.nc`). The regional grid files were last updated 2026-12-05, so the system is running ([CDIP MOP_alongshore](https://thredds.cdip.ucsd.edu/thredds/catalog/cdip/model/MOP_alongshore/catalog.html); [MOP_grids](https://thredds.cdip.ucsd.edu/thredds/catalog/cdip/model/MOP_grids/catalog.html)).

**Caveats for Rincon and all of SoCal.** The underlying swell model is linear spectral refraction. It handles only periods of 8 s and longer, has no local wind-sea, and likely underpredicts local seas on the **south-facing Santa Barbara County coast**, which is Rincon ([CDIP models](https://cdip.ucsd.edu/m/documents/models.html)). Southern California runs are driven by the Point Conception buoy, so the Channel Islands shadowing is already built in.

**Buoy outages as of November 2026.** NDBC's status report shows these problems ([NDBC wstat](https://www.ndbc.noaa.gov/wstat.shtml); [46012 USV news](https://www.ndbc.noaa.gov/news/2026-04-noaa-usv-46012-monterey-bay-sanctuary.shtml)):

| Buoy | Status |
|---|---|
| 46053 East Santa Barbara | Data sporadic or missing since 9/30/26 |
| 46054 West Santa Barbara | Transmits intermittently |
| 46086 San Clemente Basin | Intermittent since 9/12/25 |
| 46012 Half Moon Bay | Now reported by an uncrewed surface vehicle (a drone boat), not the usual buoy |

For Rincon, C Street and the San Diego breaks, CDIP buoys are the more reliable swell source. Build the app to fall back automatically: NDBC buoy, then the nearest CDIP buoy, then the MOP nowcast, ignoring readings older than about 3 hours.

**What the table flags mean.** In the per-break table below:

- **†** marks an item from the researchers' background knowledge, not checked against a live source.
- **Every MOP point ID is unverified.** Only the D prefix (San Diego) and B prefix (Santa Barbara) are confirmed. OC, L, VE, SC, SM and SF are inferred county codes.
- **Confirmed CDIP-to-NDBC pairs:** only 029 = 46214 ([data.gov](https://catalog.data.gov/dataset/029-point-reyes-ca-46214)) and 028 = 46221 ([data.gov](https://catalog-beta.data.gov/dataset/028-santa-monica-bay-ca-46221)).

**How to find the real MOP point for a break.** Open candidate files and read their latitude/longitude metadata, then pick the closest. You can do this in a browser at `https://thredds.cdip.ucsd.edu/thredds/ncss/point/cdip/model/MOP_alongshore/<ID>_nowcast.nc/dataset.html`. Rincon sits on the Santa Barbara/Ventura county line, so check both B and VE points there.

## Per-break summary table

| Break | Best open bathymetry stack | Surf-zone data and variability | Published studies | CDIP buoy [NDBC ID] / MOP | Offshore NDBC | Tide (CO-OPS) | Wind |
|---|---|---|---|---|---|---|---|
| **Mavericks** | CUDEM 2022 n37x50_w122x75 (+w122x50)†; CSMP Half Moon Bay 2 m (2006–07) | Stable rock reef; 0–10 m from lidar/old fill | 2007 CSUMB/USGS mapping; Celeris preset | 142 SF Bar [46237†]; 029 Pt Reyes [46214]; MOP "SM"† | 46012 (USV), 46026 | 9414131 Pillar Pt† else 9414290 | KHAF |
| **Ocean Beach SF** | CUDEM 2022 n38x00/n37x75_w122x75†; CoNED SF Bay / NorCal; USGS surveys 2004–2021 | Highest variability: shrinking ebb delta, outfall scour, seasonal bars | Extensive USGS (Barnard et al.) | 142 [46237†]; 029 [46214]; MOP "SF"† | 46026, 46012 | 9414290 | KSFO (bay side; poor for the beach); buoy wind preferred |
| **Steamer Lane** | CUDEM 2023 n37x00_w122x25†; CSMP Santa Cruz 2 m; USGS Lighthouse Pt map (2–25 m) | Stable bedrock ridges | USGS GIP 153 | 185 Monterey Bay W (NDBC ID unknown); 156 [46236†]; MOP "SC"† | 46042, 46012 | 9413450 Monterey; 9413745 Santa Cruz† | KWVI |
| **Rincon** | CoNED SoCal 1 m; CSMP Ventura or Carpinteria (unchecked) | Cobble point, flood-driven sand; 1967/2013 fill | None found | 111 Anacapa [46217†]; 071 Harvest [46218†]; MOP B or VE† | 46053 (down), 46054 (intermittent) | 9411340 Santa Barbara | KSBA, KOXR |
| **C Street** | CoNED SoCal 1 m; CSMP Ventura 2 m | Cobble/sand; buried cobble berm built 2011 | Managed-retreat case studies | 111 [46217†]; MOP "VE"† | 46025; 46053 (down) | 9411340 (no Ventura station verified) | KOXR |
| **Malibu** | CoNED SoCal 1 m; NCEI Santa Monica 1/3" | Chronic erosion, lagoon inlet issues; 1967/2013 fill | Climate-risk study only | 028 SM Bay [46221]; MOP "L"† | 46025 | 9410840 Santa Monica | KSMO |
| **Huntington Pier** | CoNED SoCal 1 m | Sandbar beach break, strongly seasonal | HB06 experiment (unverified details) | 092 San Pedro [46222†]; 215 [46253†]; MOP "OC"† | 46025, 46086 (intermittent) | 9410580 Newport; 9410660 LA | KSNA |
| **Lower Trestles** | CoNED SoCal 1 m | Cobble delta plus sand; 1967/2013 fill | funwaveC simulation (no paper) | 043 Camp Pendleton [46242†]; 045 Oceanside [46224†]; MOP "OC"† | 46086 (intermittent) | 9410580; 9410230 | KCRQ |
| **Swami's** | CoNED SoCal 1 m; NCEI San Diego 1/3"; Cardiff MOP surveys nearby | Measured seasonal cycle nearby (2001–16) | Nourishment documents only | 045 [46224†]; 100 Torrey Pines Outer [46225†]; MOP ~D0685–D0700† | 46086 (intermittent) | 9410230 La Jolla | KCRQ |
| **Blacks** | CoNED SoCal 1 m; Torrey Pines MOP surveys; NCEX 4 m grid | Canyon-controlled; measured profiles nearby | Magne et al. 2007 (NCEX) | 100 [46225†]; 201 Scripps Nearshore [46254†]; MOP ~D0520–D0550† | 46086; 46232 Pt Loma† | 9410230 La Jolla | KNKX (inland); buoy or Scripps Pier wind preferred |

**Status of the tide stations.** The 2026 status of every tide station (active gauge vs. predictions only) was not confirmed. Check them with NOAA's station metadata API ([CO-OPS mdapi](https://api.tidesandcurrents.noaa.gov/mdapi/prod/)).

**Inland wind stations.** The airport wind stations, especially KSFO and KNKX, sit inland and miss beach sea breezes. Modeled wind (HRRR, below) is often a better choice than any of them.

## Boussinesq models hit the sweet spot for a scenario grid

**Three families of models.** The candidates fall into three groups, each answering a different question.

**Phase-averaged models (SWAN, XBeach surfbeat).** These model wave energy, not individual waves. They give height, direction and breaking-dissipation maps, but no individual crests. In a benchmark of overtopping models they had a "considerable speed advantage" over the others ([Lashley et al.](https://arxiv.org/pdf/2006.03508)).

**Phase-resolving models (SWASH, XBeach non-hydrostatic, FUNWAVE-TVD, funwaveC, Celeris).** These simulate every individual wave. They give breaking onset, breaking location, bores, peel and face height. However, they treat breaking as a vertical shock front, so none of them draws an overturning lip. In the same benchmark, the non-hydrostatic XBeach mode and the Boussinesq model BOSZ "performed well at reasonable cost". SWASH and OpenFOAM were the slowest, and "more computationally demanding models do not guarantee more accurate" results ([Lashley et al.](https://arxiv.org/pdf/2006.03508)).

**CFD (OpenFOAM/olaFlow, REEF3D).** Only full fluid dynamics resolves the barrel. That benchmark ran OpenFOAM on a 16-core workstation, and it struggled with wave propagation over long shallow slopes. CFD is realistic only for a 2D slice or a small 3D patch, not hundreds of scenarios.

| Model | Breaking output | Beginner setup | License |
|---|---|---|---|
| Celeris-WebGPU | Crests, eddy-viscosity breaking, foam; exports binary surfaces | Open a web page | GPL (Advent version, per its paper) |
| FUNWAVE-TVD | Shock-capturing breaking; spectral wavemaker; MPI; GPU version 4–7× faster | Compile on Linux | BSD-style† |
| funwaveC | Nwogu Boussinesq; directional random waves | Old gtk 1.2 dependency | GPL |
| SWASH | Non-hydrostatic; good from deep to shallow water | Moderate | GPL† |
| XBeach | Surfbeat (wave groups) or non-hydrostatic (individual waves) | Windows binaries exist | LGPL |
| SWAN | Height, direction, dissipation only | Windows binaries exist | GPL† |
| OpenFOAM/olaFlow, REEF3D | Resolves the plunging lip | CFD expertise and many cores | GPL† |

Sources for the table: [FUNWAVE docs](https://fengyanshi.github.io/build/html/what_is_funwave.html), [FUNWAVE-GPU](https://doaj.org/article/5a14917a05b14fff898a45f9106ab9e4), [funwaveC](https://falk.ucsd.edu/funwaveC.html), [CSDMS XBeach](https://csdms.colorado.edu/wiki/Model:XBeach), [Celeris Advent paper](https://arxiv.org/pdf/1611.05984). † marks licenses that were not confirmed on a fetched page.

**Why start with Celeris-WebGPU.** It runs in the browser on WebGPU, which now ships in all major browsers ([web.dev](https://web.dev/blog/webgpu-supported-major-browsers)). It solves extended Boussinesq equations and models breaking with the Kennedy et al. scheme. It accepts a **TMA swell spectrum (height, period, direction)** or a custom spectrum file. It ships about **50 surf-site presets, including Mavericks and Scripps Pier**. It exports 2D surfaces, time stacks and nested-grid boundary files ([plynett.github.io](https://plynett.github.io); [Celeris source discussion](https://celeris.discourse.group/t/celeris-webgpu-theory-source-code/26)). For someone who already prototypes in a browser, nothing is closer at hand.

**Its limits.** Whether Celeris-WebGPU can be scripted for unattended batch runs is unverified. Its bathymetry file format also needs to be read from the example downloads. FUNWAVE-TVD on a rented Linux machine is the scale-up path.

**Recommended pipeline**

**Step 1: Prepare the bathymetry.** For each break:

- Download the CUDEM or CoNED tiles, plus the CSMP block.
- Reproject to UTM and resample to about 2–3 m.
- Convert NAVD88 to MLLW with NOAA VDatum so tide offsets line up.
- Rotate the grid to face the dominant swell.
- Add a flat offshore strip where the model generates waves.

The domain should run from about 15–20 m depth to shore, roughly 1.5–3 km alongshore. That works out to about 0.5–3 million cells. This sizing is the researchers' estimate; no published grid for these breaks exists.

**Step 2: Set the offshore boundary.** Drive the offshore edge with parametric TMA spectra fitted to CDIP MOP or buoy climatology. Both FUNWAVE and Celeris accept these ([FUNWAVE wavemaker](https://fengyanshi.github.io/build/html/wavemaker.html)).

**Step 3: Choose the scenario grid.** A reasonable first pass is **4 heights × 4 periods × 4 directions × 3 tides = 192 runs**, growing to about 450. Two shortcuts keep this manageable:

- Run SWAN for every combination, and run the Boussinesq model only on a sparser subset that calibrates SWAN's breaking zone.
- Use coarse direction bins. One jetty study found surf-zone wave direction varied by only about 14° regardless of swell origin, so peel angle changed little ([Scarfe et al. 2003](https://escholarship.org/content/qt28612336/qt28612336.pdf?t=lnq5gp)).

**Step 4: Extract surf-quality metrics.** Pull the standard surfability parameters from each run's breaking map:

- **Peel angle:** 0° is a closeout.
- **Breaker height:** use H1/10 (the average of the highest tenth of waves) rather than significant height.
- **Section length.**
- **Breaker intensity:** from Mead & Black's seabed-gradient formula, Y = 0.065X + 0.821.

Hutt's skill table rates a 27–29° peel angle as expert-only and 60° or more as beginner-friendly ([Scarfe et al. 2003](https://escholarship.org/content/qt28612336/qt28612336.pdf?t=lnq5gp)). The intensity number is what should drive the viewer's procedural barrel, since the Boussinesq models cannot produce one.

**Step 5: Export for the viewer.** For each scenario, export:

- A breaking-line polyline, with height and peel angle at each vertex.
- Height and foam-probability rasters as 16-bit PNGs, a few tens of kB each.
- A JSON file of scalar metrics.
- Optionally, a short surface animation for a few "hero" scenarios.

The browser then interpolates between neighboring scenarios. This step is the researchers' design: no published example of a surf lookup table for a web viewer was found.

## Browser-ready APIs: three work directly, two need a relay

| Source | What it gives | Key? | Terms | Browser-direct (CORS) |
|---|---|---|---|---|
| Open-Meteo Marine | Swell partitions (height, period, direction), 7–16 days, global models at 8–25 km | No | Free tier non-commercial; CC BY 4.0 with visible link; <10,000 calls/day | Believed yes (not tested) |
| Open-Meteo Forecast (HRRR) | 3 km wind, hourly updates, 18–48 h | No | Same terms | Believed yes (not tested) |
| NOAA CO-OPS | MLLW tide predictions, observed water level, wind | No; add `application=` | US government data; courtesy credit | Believed yes (not tested) |
| NWS api.weather.gov | 2.5 km forecaster-edited wind, 7 days | No (key planned) | User-Agent required (browsers send their own) | Believed yes (not tested) |
| CDIP (ERDDAP/THREDDS) | Measured directional spectra; MOP nearshore points | No | No formal license or citation policy found | Unknown |
| NDBC realtime2 | Hourly text files, 45 days of history | No | Asks users to minimize retrievals | Reported blocked; plan a relay |

**Open-Meteo.** It is free only for non-commercial use, such as sites without ads or subscriptions. It requires a "Weather data by Open-Meteo.com" link next to the data and has commercial plans for anything monetized ([Open-Meteo Terms](https://open-meteo.com/en/terms); [Licence](https://open-meteo.com/en/licence)). Its own documentation warns that "accuracy at coastal areas is limited". Its sea-level variable is referenced to global mean sea level, not MLLW ([Marine docs](https://open-meteo.com/en/docs/marine-weather-api)). So use it for offshore swell input only, and take tides from CO-OPS. HRRR wind will be retired when NOAA releases RRFS v2, so code should tolerate the model ID changing ([Open-Meteo HRRR docs](https://open-meteo.com/en/docs/gfs-api)).

**NOAA tides (CO-OPS).** Predictions can be requested up to 10 years ahead as high/low times, or one year at finer intervals ([CO-OPS API](https://tidesandcurrents.noaa.gov/api/)). Tides are therefore easy to pre-fetch once a year.

**NWS (api.weather.gov).** Its docs require a User-Agent header ([NWS API](https://www.weather.gov/documentation/services-web-API)). Browsers cannot set that header themselves, but a maintainer discussion says low-volume browser calls are fine ([weather-gov discussion #806](https://github.com/weather-gov/api/discussions/806)).

**NDBC.** Developers widely report that NDBC blocks browser fetches ([NDBC FAQ](https://www.ndbc.noaa.gov/faq/rt_data_access.shtml); [Espruino forum](https://forum.espruino.com/conversations/370464/)). NOAA's ERDDAP mirror (`cwwcNDBCMet`) is an alternative.

**Surfline.** No official public API exists. The endpoints community projects use are undocumented and have been blocked before ([Tidbyt forum](https://discuss.tidbyt.com/t/procedure-for-api-blocking-tidbyt-servers/5107)). Surfline's own terms were not retrieved, so do not assume either way.

⚠️ **None of the CORS statements above was live-tested.** The research sandbox's proxy blocked every host. "CORS" is the browser rule that decides whether a web page may read data from another website. You can test it yourself in about 30 seconds:

1. Open any web page in Chrome.
2. Press F12, which opens the developer tools.
3. Click the **Console** tab.
4. Paste the code below and press Enter.

```js
for (const u of [
 "https://marine-api.open-meteo.com/v1/marine?latitude=33.66&longitude=-118.01&hourly=swell_wave_height",
 "https://api.open-meteo.com/v1/forecast?latitude=33.66&longitude=-118.01&hourly=wind_speed_10m",
 "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&station=9410660&datum=MLLW&interval=hilo&units=english&time_zone=lst_ldt&format=json&date=today&application=corstest",
 "https://api.weather.gov/points/33.66,-118.01",
 "https://www.ndbc.noaa.gov/data/realtime2/46025.txt",
 "https://erddap.cdip.ucsd.edu/erddap/tabledap/wave_agg.das",
 "https://thredds.cdip.ucsd.edu/thredds/dodsC/cdip/realtime/100p1_rt.nc.das"])
 fetch(u).then(r=>console.log("OK", r.status, u)).catch(e=>console.log("BLOCKED (CORS?)", u));
```

"OK" means your page can call that source directly. "BLOCKED" means it needs a relay.

**Relay options for blocked sources.** There are two free relays.

| Relay | How it works | Limits |
|---|---|---|
| GitHub Action (recommended to start) | A small YAML file in `.github/workflows/`, editable entirely in GitHub's website with no terminal. It fetches NDBC, CDIP and tides every 30–60 minutes and saves JSON next to your site. | Schedules run no more often than every 5 minutes, can be delayed or dropped under load, and switch off after 60 days without repo activity. Each data commit counts as activity. ([schedule syntax](https://github.github.com/gh-aw/reference/schedule-syntax); [HackerNoon](https://hackernoon.com/your-github-actions-cron-job-can-disappear-without-failing)) |
| Cloudflare Worker | A live proxy that adds the missing browser permission. | Free tier allows 100,000 requests per day but only 10 ms of CPU each, too little to parse NetCDF ([Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits)) |

## Conclusion

The data side of this project is more mature than the modeling side. Each of the ten breaks has a clear offshore bathymetry source and a CDIP/MOP feed. The genuine unknown is the surf zone itself: the depths that decide where a wave peels are decades old at most breaks. A model built on those depths will look precise while being wrong by season.

That changes what to build first. The best near-term move is not a bigger scenario grid. It is to start with **Blacks and Swami's**, where measured surf-zone profiles and a published canyon study let you check the model against reality, and **Mavericks**, where Celeris already ships a preset and the reef is stable. Treat the sandy breaks (Ocean Beach, Huntington) as "seasonal variants" that need summer and winter bathymetry runs.

A beginner-friendly order of work:

1. Run the CORS console test above.
2. Open the Celeris-WebGPU Mavericks preset and export one breaking scenario.
3. In Claude Code, have it write the GDAL bathymetry-prep script and the GitHub Action for you, then verify the flagged MOP IDs and tile bounding boxes before any batch run.
