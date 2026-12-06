# California Swell Lab

An interactive model of North Pacific storms, swell and wave shape at California surf breaks, starting with Santa Barbara and Ventura.

- `index.html` is the whole app (served by GitHub Pages).
- Edit `src/template.html`, then run `python3 build.py` to rebuild `index.html`.
- Coastline: Natural Earth via world-atlas. Live mode reads Open-Meteo (GFS pressure, 250 hPa winds, marine swell and sea level).
- Seafloor: USGS CoNED 1 m topobathy at Rincon (`coned_rincon.json`), NOAA BlueTopo for other Santa Barbara and Ventura breaks (`src/bathy.json`), typical profiles elsewhere.
- `breakview.js` draws the Wave 3D and Wave shape views.
- `flowgl.js` animates the wind and swell flow on the maps (adapted from [mapbox/webgl-wind](https://github.com/mapbox/webgl-wind), ISC license).
- Project overview, data sources and next steps: `PROJECT.md`.
