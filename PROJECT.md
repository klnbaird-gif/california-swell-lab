# Energy Wave Model: California Swell Lab

One home for the project. Any chat or Claude Code session should start here.

## Where things live

- **This repo** (source of truth): `klnbaird-gif/california-swell-lab`
- **Live site** (GitHub Pages): https://klnbaird-gif.github.io/california-swell-lab/
- **Claude preview copy** (artifact, kept identical to `main`): https://claude.ai/artifact/FKkTJ9QHEBrPsmYqw1DcwG
- Earlier prototypes, kept for reference only: California Break Forecast map (https://claude.ai/artifact/Qneg4uVHeUg8qHigNPvvkM) and Rincon Point 3D (https://claude.ai/artifact/AZJFE85hNqroeWHMNFxtPC).

## How the app is built

- `src/template.html` is the app. `python3 build.py` inlines `src/coast.json`, `src/world.json` and `src/bathy.json` into `index.html`. Never edit `index.html` by hand.
- `breakview.js` is the detailed 3D break engine (Wave 3D tab, Wave shape tab, Close-up and In the curl cameras). The page loads it with a plain `<script>` tag.
- `coned_rincon.json` is the USGS CoNED seafloor and land for Rincon, loaded by `breakview.js`.
- `flowgl.js` draws the animated wind and swell particles on both maps using the graphics card (technique adapted from mapbox/webgl-wind, ISC license). The California map has a Swell / Wind / Off switch. If WebGL is unavailable or reduced motion is on, the page falls back to the older drawing.
- `tools/bathy_bluetopo.py` builds `src/bathy.json` (NOAA BlueTopo depths for Santa Barbara and Ventura breaks).
- `tools/coned_rincon.py` builds `coned_rincon.json`.

## The model, end to end

1. **Storms to swell** (Pacific map): pressure systems give surface wind; fetch and duration give swell height and period (JONSWAP), travel time from group speed.
2. **Swell to break**: swell windows traced from the coastline (islands and points block), Komar and Gaudiano breaking height, Iribarren number for breaker type, tide and wind adjustments. This is `model(b)` in the template.
3. **Break to 3D wave** (`breakview.js`): an eikonal phase field over the real seafloor bends the swell around points and reefs; shoaling from group speed; breaking where height reaches 0.78 × depth; heights calibrated so the biggest breaker matches `model(b)`; GPU shader draws the face, lip, foam, wind chop and spray at true scale.
4. **Wave shape**: a side view of set waves along their path through the peak, over the real seafloor profile.

## Data sources

- Seafloor: USGS CoNED Southern California topobathy (1 m, Rincon), NOAA BlueTopo (other Santa Barbara and Ventura breaks), typical profiles elsewhere.
- Live mode: Open-Meteo GFS pressure, 250 hPa winds, marine swell and sea level (works on GitHub Pages, not inside Claude).
- Research behind the next steps: `docs/california-surf-break-modeling-data.md` (seafloor datasets per break, nearest buoys and tide and wind stations, model options, free data APIs).

## Next steps

- Add CoNED or BlueTopo grids for the other breaks (Malibu, C Street, Huntington, Trestles, Swami's, Blacks; NorCal from CUDEM).
- Live buoy and tide data through a scheduled GitHub Action (NDBC and CDIP need a relay; NOAA tides and Open-Meteo work from the browser).
- Precomputed nearshore runs (Celeris-WebGPU first, FUNWAVE later) feeding the 3D view.
- Bring the 10-break California map and 5-day forecast list from the Break Forecast prototype into the Swell Lab.

## Workflow

Edit in a branch, run `python3 build.py`, open a pull request, merge to `main`. GitHub Pages redeploys in about a minute. Then republish the same files to the Claude preview artifact so both stay identical.

## Spot ratings (Weak / Poor / Fair / Good / Epic)

Each spot has a best-window entry in `WIN` inside `src/template.html`: swell directions, minimum period and tide range (metres above MLLW). Size comes from each spot's `ideal` range, and the best wind is offshore, worked out from the way the spot faces (light wind under about 4 kt also counts as good).
`rate()` scores size, swell angle, period, wind and tide from 0 to 1 each, then combines them into a 0–100 score and a label. Epic needs every factor near perfect.
`forecast()` scores every hour for today and tomorrow (the Open-Meteo hourly forecast in Live mode, the current setup held steady in Simulate), and `bestTimes()` picks the best daylight block for each day.
The window values are starting points from common local knowledge. Tune them as you surf each spot.

## Forecast models (Live mode)

The break panel's Forecast section lets you switch wave and wind models. All data comes from Open-Meteo (free for non-commercial use, CC BY 4.0, credit shown on the page).

- **Wave models:** ECMWF WAM (about 15 days, total waves only), NOAA GFS Wave (16 days, up to 3 swells), Météo-France MFWAM (10 days, 2 swells), DWD GWAM (7 days, 1 swell).
- **Wind models:** NOAA GFS (16 days), ECMWF IFS and ECMWF AIFS (15 days), Canada GEM (10 days), DWD ICON (7 days), NOAA HRRR (2 days, high resolution). When a wind model runs out, GFS fills in.
- **Tide:** Météo-France sea level for about 10 days, then extended by fitting the main tide cycles (M2, S2, K1, O1) to those 10 days.
- **Models compared:** a chart of each wave model's biggest daytime surf per day at the spot, run through our breaking model.

The GitHub site loads all of this fresh in the browser. Pages inside Claude can't reach outside websites, so they use the saved snapshot `forecast.json`. To refresh the snapshot, run `python3 tools/fetch_forecast.py` from the repository folder, then rebuild and republish.

## Spots and regions

90 spots from Crescent City to Imperial Beach, in 8 regions (North Coast, San Francisco and San Mateo, Santa Cruz and Monterey, Central Coast, Santa Barbara and Ventura, Los Angeles, Orange County, San Diego). The original 23 are in `BREAKS` in `src/template.html`; the newer 67 are in `MORE`, with their best windows in `MOREWIN` and counties in `MORECTY`. Each new spot's position was checked to be within 1 km of the coastline, and its facing direction against the coastline's direction.
Only Santa Barbara and Ventura has the detailed swell grid and seafloor survey data. Other regions use the 0.1° statewide grid and typical seafloor profiles.
Nearby spots share one offshore forecast point (75 points for 90 spots) to keep requests within Open-Meteo's free limits. If you add spots, regenerate `tools/forecast_points.json` from the page (`window.__swl.fxPts()` in the browser console) before running `tools/fetch_forecast.py`.
`tools/fetch_forecast.py` saves each finished request in `tools/.cache`, so if Open-Meteo's daily limit stops it, run it again later and it picks up where it left off.

## Energy and consistency

- **Energy** (kW per metre of wave crest) is the power of the swell reaching the spot after island shadowing and refraction: ρg²H²T/64π for each swell, added together. In this model breaking height comes from the same energy flux, so energy feeds the score through the **Size & energy** bar rather than being counted twice. Labels: under 1 Low, 1–4 Moderate, 4–12 Strong, 12+ Very strong.
- **Consistency** (0–100) is 60% the share of energy carried by the main swell (one swell is steady, several competing swells are jumbled) and 40% how organized that swell is (8 s → low, 14 s+ → high). It is its own factor in the score, and Epic needs it at 75 or above. With ECMWF WAM, which only gives total waves, consistency is estimated from the period alone and capped lower.
- The panel also says whether energy is building, holding or dropping over the next 6 hours.

## Tide in the forecast

Each forecast day row shows a small tide curve (green band = the spot's best tide) with that day's high and low times and heights. The Tide chart shows the selected day and the next with high/low times, the best-tide band and night shading. Saved 3-hourly tide data is smoothed with a Catmull-Rom curve so high and low times land between the saved points. Heights are approximate, in feet above mean lower low water.
