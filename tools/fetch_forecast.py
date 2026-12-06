"""Save a multi-model surf forecast snapshot (forecast.json) for the Swell Lab.

The page fetches live data itself on the GitHub site. Inside Claude, pages can't
reach outside websites, so the page falls back to this saved snapshot.

Run from the repository folder:  python3 tools/fetch_forecast.py
Data: Open-Meteo (CC BY 4.0) with NOAA GFS Wave, ECMWF WAM, Meteo-France MFWAM,
DWD GWAM wave models and NOAA GFS / HRRR, ECMWF IFS / AIFS, DWD ICON, CMC GEM wind models.
"""
import json, urllib.request, urllib.parse, datetime, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
# forecast_points.json: offshore points shared by nearby spots ('pts') and which point each spot uses ('map').
# Regenerate it from the page if spots change: window.__swl.fxPts() in the browser console.
FP = json.load(open(os.path.join(HERE, 'forecast_points.json')))
PTS = FP['pts']; IDS = [str(k) for k in range(len(PTS))]
LAT = ','.join(str(p[0]) for p in PTS); LON = ','.join(str(p[1]) for p in PTS)
TZ = 'America/Los_Angeles'; DT = 3; DAYS = 16
WAVE = {'ncep_gfswave016': 3, 'meteofrance_wave': 2, 'dwd_gwam': 1, 'ecmwf_wam': 0}
WIND = ['gfs_seamless', 'ecmwf_ifs025', 'ecmwf_aifs025_single', 'gem_seamless', 'icon_seamless', 'ncep_hrrr_conus']

import hashlib
CACHE = os.path.join(HERE, '.cache'); os.makedirs(CACHE, exist_ok=True)
def get(url, **q):
    # Open-Meteo's free tier has per-minute and per-hour limits, so pause between big requests.
    # Each finished request is saved in tools/.cache for 3 hours, so a stopped run picks up where it left off.
    full = url + '?' + urllib.parse.urlencode(q, safe=',')
    f = os.path.join(CACHE, hashlib.md5(full.encode()).hexdigest() + '.json')
    if os.path.exists(f) and time.time() - os.path.getmtime(f) < 3 * 3600: return json.load(open(f))
    if os.environ.get('SNAP_OFFLINE'): raise RuntimeError('not saved yet')
    for k in range(12):
        try:
            with urllib.request.urlopen(full, timeout=90) as r: out = json.load(r)
            json.dump(out, open(f, 'w')); time.sleep(65); return out
        except Exception as e:
            if k == 11: raise
            print('  waiting, Open-Meteo said:', e, flush=True); time.sleep(240)
def lst(j): return j if isinstance(j, list) else [j]
def ints(a, f): return [None if v is None else round(v * f) for v in a[::DT]]

snap = {'v': 2, 'pts': PTS, 'map': FP['map'], 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='minutes'), 'dt': DT, 'ids': IDS, 'sea': {}, 'w': {}, 'a': {}}
sea = lst(get('https://marine-api.open-meteo.com/v1/marine', latitude=LAT, longitude=LON, hourly='sea_level_height_msl', forecast_days=10, timezone=TZ))
snap['t0'] = sea[0]['hourly']['time'][0]
for i, r in zip(IDS, sea): snap['sea'][i] = ints(r['hourly']['sea_level_height_msl'], 100)
for m, n in WAVE.items():
    print('waves', m, flush=True)
    if n:
        v = []
        for k, p in enumerate(['swell_wave', 'secondary_swell_wave', 'tertiary_swell_wave'][:n]): v += [p + '_height', p + '_period', p + '_direction']
    else:
        v = ['wave_height', 'wave_peak_period', 'wave_direction']
    res = lst(get('https://marine-api.open-meteo.com/v1/marine', latitude=LAT, longitude=LON, hourly=','.join(v), models=m, forecast_days=DAYS, timezone=TZ))
    snap['w'][m] = {i: [ints(r['hourly'][k], 100 if k.endswith('height') else 10 if k.endswith('period') else 1) for k in v] for i, r in zip(IDS, res)}
OFFLINE = os.environ.get('SNAP_OFFLINE')  # set to use only what is already saved in tools/.cache
def get_or_none(*a, **k):
    try: return get(*a, **k)
    except Exception as e: print('  skipped:', e, flush=True); return None
for m in WIND:
    print('wind', m, flush=True)
    res = get_or_none('https://api.open-meteo.com/v1/forecast', latitude=LAT, longitude=LON, hourly='wind_speed_10m,wind_direction_10m', models=m, forecast_days=DAYS, timezone=TZ, wind_speed_unit='ms')
    if res is None: continue
    res = lst(res)
    snap['a'][m] = {i: [ints(r['hourly']['wind_speed_10m'], 10), ints(r['hourly']['wind_direction_10m'], 1)] for i, r in zip(IDS, res)}
# current GFS pressure and jet for the Pacific map
la, lo = [], []
for lat in range(15, 61, 5):
    for lon in range(-180, -104, 5): la.append(lat); lo.append(lon)
g = get_or_none('https://api.open-meteo.com/v1/gfs', latitude=','.join(map(str, la)), longitude=','.join(map(str, lo)), hourly='pressure_msl,wind_speed_250hPa,wind_direction_250hPa', wind_speed_unit='ms', forecast_days=1, timezone='GMT')
old = os.path.join(HERE, '..', 'forecast.json')
if g is None:  # keep the last saved Pacific pressure map
    snap['gfs'] = json.load(open(old))['gfs']
else:
  g = lst(g)
  now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:00'); k = max(0, g[0]['hourly']['time'].index(now) if now in g[0]['hourly']['time'] else 0)
  snap['gfs'] = {'p': [r['hourly']['pressure_msl'][k] for r in g], 'js': [r['hourly']['wind_speed_250hPa'][k] for r in g], 'jd': [r['hourly']['wind_direction_250hPa'][k] for r in g]}
out = os.path.join(HERE, '..', 'forecast.json')
json.dump(snap, open(out, 'w'), separators=(',', ':'))
print('saved', out, os.path.getsize(out) // 1024, 'KB, starts', snap['t0'])
