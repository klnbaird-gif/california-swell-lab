# Build coned_rincon.json: USGS CoNED Southern California topobathy (1 m, NAVD88) resampled to 4 m
# in the Swell Lab's local frame for Rincon (X = metres offshore along the break's facing bearing,
# Y = metres alongshore, positive to the right looking out to sea). Heights stored as int16 decimetres.
#
# Needs: pip install rasterio pyproj scipy numpy
# The source tile (~860 MB) is Southern_California_Topobathy_DEM_1m_A_05.tif from
# https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/dem/CA_Southern_CoNED_DEM_2016_8658/
# For another break, change LAT0/LON0/FACE/ID and the tile (find it in the dataset's .vrt).
import base64, json, sys
import numpy as np, rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds
from scipy.ndimage import map_coordinates, distance_transform_edt

TILE = sys.argv[1] if len(sys.argv) > 1 else 'Southern_California_Topobathy_DEM_1m_A_05.tif'
ID, LAT0, LON0, FACE = 'rin', 34.3735, -119.478, 205.0
X = np.arange(-300, 901, 4.0)
Y = np.arange(-700, 701, 4.0)

t = Transformer.from_crs(4326, 26911, always_xy=True)
E0, N0 = t.transform(LON0, LAT0)
d, dr = np.radians(FACE), np.radians(FACE + 90)
XX, YY = np.meshgrid(X, Y)
E = E0 + XX * np.sin(d) + YY * np.sin(dr)
N = N0 + XX * np.cos(d) + YY * np.cos(dr)

ds = rasterio.open(TILE)
w = from_bounds(E.min() - 20, N.min() - 20, E.max() + 20, N.max() + 20, ds.transform).round_offsets().round_lengths()
a = ds.read(1, window=w).astype('float32')
a[a < -1000] = np.nan
if np.isnan(a).any():
    a = a[tuple(distance_transform_edt(np.isnan(a), return_distances=False, return_indices=True))]
tr = ds.window_transform(w)
z = map_coordinates(a, [(N - tr.f) / tr.e - 0.5, (E - tr.c) / tr.a - 0.5], order=1, mode='nearest')
dm = np.clip(np.round(z * 10), -32000, 32000).astype('<i2')
json.dump({'src': 'USGS CoNED Southern California topobathy DEM (1930-2014, compiled 2016), 1 m, NAVD88; resampled to 4 m',
           'id': ID, 'x0': float(X[0]), 'y0': float(Y[0]), 'dx': 4, 'nx': len(X), 'ny': len(Y), 'face': FACE, 'lat': LAT0, 'lon': LON0,
           'z': base64.b64encode(dm.tobytes()).decode()}, open('coned_rincon.json', 'w'))
print('wrote coned_rincon.json', z.shape, float(z.min()), float(z.max()))
