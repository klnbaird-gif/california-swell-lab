"""Save a multi-model surf forecast snapshot (forecast.json) for the Swell Lab.

The page fetches live data itself on the GitHub site. Inside Claude, pages can't
reach outside websites, so the page falls back to this saved snapshot.

Run from the repository folder:  python3 tools/fetch_forecast.py
Data: Open-Meteo (CC BY 4.0) with NOAA GFS Wave, ECMWF WAM, Meteo-France MFWAM,
DWD GWAM wave models and NOAA GFS / HRRR, ECMWF IFS / AIFS, DWD ICON, CMC GEM wind models.
"""
import json, urllib.request, urllib.parse, datetime, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
PTS = json.load(open(os.path.join(HERE, 'forecast_points.json')))
IDS = list(PTS)
LAT = ','.join(str(PTS[i][0]) for i in IDS); LON = ','.join(str(PTS[i][1]) for i in IDS)
TZ = 'America/Los_Angeles'; DT = 3; DAYS = 16
WAVE = {'ncep_gfswave016': 3, 'meteofrance_wave': 2, 'dwd_gwam': 1, 'ecmwf_wam': 0}
WIND = ['gfs_seamless', 'ecmwf_ifs025', 'ecmwf_aifs025_single', 'gem_seamless', 'icon_seamless', 'ncep_hrrr_conus']

def get(url, **q):
    full = url + '?' + urllib.parse.urlencode(q, safe=',')
    for k in range(4):
        try:
            with urllib.request.urlopen(full, timeout=60) as r: return json.load(r)
        except Exception as e:
            if k == 3: raise
            time.sleep(3)
def lst(j): return j if isinstance(j, list) else [j]
def ints(a, f): return [None if v is None else round(v * f) for v in a[::DT]]

snap = {'v': 1, 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='minutes'), 'dt': DT, 'ids': IDS, 'sea': {}, 'w': {}, 'a': {}}
sea = lst(get('https://marine-api.open-meteo.com/v1/marine', latitude=LAT, longitude=LON, hourly='sea_level_height_msl', forecast_days=DAYS, timezone=TZ))
snap['t0'] = sea[0]['hourly']['time'][0]
for i, r in zip(IDS, sea): snap['sea'][i] = ints(r['hourly']['sea_level_height_msl'], 100)
for m, n in WAVE.items():
    if n:
        v = []
        for k, p in enumerate(['swell_wave', 'secondary_swell_wave', 'tertiary_swell_wave'][:n]): v += [p + '_height', p + '_period', p + '_direction']
    else:
        v = ['wave_height', 'wave_peak_period', 'wave_direction']
    res = lst(get('https://marine-api.open-meteo.com/v1/marine', latitude=LAT, longitude=LON, hourly=','.join(v), models=m, forecast_days=DAYS, timezone=TZ))
    snap['w'][m] = {i: [ints(r['hourly'][k], 100 if k.endswith('height') else 10 if k.endswith('period') else 1) for k in v] for i, r in zip(IDS, res)}
res = lst(get('https://api.open-meteo.com/v1/forecast', latitude=LAT, longitude=LON, hourly='wind_speed_10m,wind_direction_10m', models=','.join(WIND), forecast_days=DAYS, timezone=TZ, wind_speed_unit='ms'))
for m in WIND:
    snap['a'][m] = {i: [ints(r['hourly']['wind_speed_10m_' + m], 10), ints(r['hourly']['wind_direction_10m_' + m], 1)] for i, r in zip(IDS, res)}
# current GFS pressure and jet for the Pacific map
la, lo = [], []
for lat in range(15, 61, 5):
    for lon in range(-180, -104, 5): la.append(lat); lo.append(lon)
g = lst(get('https://api.open-meteo.com/v1/gfs', latitude=','.join(map(str, la)), longitude=','.join(map(str, lo)), hourly='pressure_msl,wind_speed_250hPa,wind_direction_250hPa', wind_speed_unit='ms', forecast_days=1, timezone='GMT'))
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:00'); k = max(0, g[0]['hourly']['time'].index(now) if now in g[0]['hourly']['time'] else 0)
snap['gfs'] = {'p': [r['hourly']['pressure_msl'][k] for r in g], 'js': [r['hourly']['wind_speed_250hPa'][k] for r in g], 'jd': [r['hourly']['wind_direction_250hPa'][k] for r in g]}
out = os.path.join(HERE, '..', 'forecast.json')
json.dump(snap, open(out, 'w'), separators=(',', ':'))
print('saved', out, os.path.getsize(out) // 1024, 'KB, starts', snap['t0'])
