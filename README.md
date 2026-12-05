# California Swell Lab

An interactive model of North Pacific storms, swell and wave shape at California surf breaks, starting with Santa Barbara and Ventura.

- `index.html` is the whole app (served by GitHub Pages).
- Edit `src/template.html`, then run `python3 build.py` to rebuild `index.html`.
- Coastline: Natural Earth via world-atlas. Live mode reads Open-Meteo (GFS pressure, 250 hPa winds, marine swell and sea level).
- Seafloor profiles per break are typical shapes, not survey bathymetry yet.
