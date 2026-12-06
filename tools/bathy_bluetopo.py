import sqlite3,math,os,json,subprocess,sys
import numpy as np,tifffile
from pyproj import Transformer
BRK=[('cp',34.4045,-119.8445,195),('lb',34.4015,-119.7015,175),('ham',34.4165,-119.6375,185),('rin',34.3735,-119.478,205),
     ('pit',34.3195,-119.3935,205),('ew',34.2895,-119.3335,215),('cst',34.2745,-119.2985,215),('ss',34.1505,-119.2235,225)]
S='/tmp/swell/bt/scheme.gpkg';T='BlueTopo_Tile_Scheme_20261203_131054'
c=sqlite3.connect(S)
tr=Transformer.from_crs(4326,26911,always_xy=True)
def dest(lat,lon,b,dm):
    d=dm/6371000;b=math.radians(b);p=math.radians(lat);l=math.radians(lon)
    p2=math.asin(math.sin(p)*math.cos(d)+math.cos(p)*math.sin(d)*math.cos(b))
    l2=l+math.atan2(math.sin(b)*math.sin(d)*math.cos(p),math.cos(d)-math.sin(p)*math.sin(p2))
    return math.degrees(p2),math.degrees(l2)
cache={}
def tile(link):
    if link in cache:return cache[link]
    f='/tmp/swell/bt/tiles/'+link.split('/')[-1]
    if not os.path.exists(f):subprocess.run(['curl','-s','-m','180','-o',f,link],check=True)
    t=tifffile.TiffFile(f);p=t.pages[0];a=p.asarray()[:,:,0]
    tp=p.tags['ModelTiepointTag'].value;sc=p.tags['ModelPixelScaleTag'].value
    cache[link]=(a,tp[3],tp[4],sc[0]);return cache[link]
NX,NY,DX=126,141,8.0
out={};org={}
for bid,lat,lon,face in BRK:
    # find the shoreline on the centre line, put it 150 m from the grid's landward edge
    line=[]
    for X in range(-800,801,8):
        a,b=dest(lat,lon,face,X);ex,ny=tr.transform(b,a);v=np.nan
        q=f'select t.GeoTIFF_Link from rtree_{T}_geom r join {T} t on t.fid=r.id where r.maxx>{b} and r.minx<{b} and r.maxy>{a} and r.miny<{a}'
        for (L,) in c.execute(q):
            A,x0,y0,sc_=tile(L);ci=int((ex-x0)/sc_);ri=int((y0-ny)/sc_)
            if 0<=ri<A.shape[0] and 0<=ci<A.shape[1] and not np.isnan(A[ri,ci]):v=A[ri,ci]
        line.append((X,v))
    sx=0
    for k in range(len(line)-1,0,-1):
        if not np.isnan(line[k][1]) and line[k][1]>=0.3: sx=line[k][0];break
    o=dest(lat,lon,face,sx-150)
    pts=[];lats=[];lons=[]
    for j in range(NY):
        Y=-560+j*DX
        for i in range(NX):
            X=i*DX
            a,b2=dest(o[0],o[1],face,X);a,b2=dest(a,b2,(face+90)%360,Y);lats.append(a);lons.append(b2)
    la=np.array(lats);lo=np.array(lons)
    q=f'select t.GeoTIFF_Link from rtree_{T}_geom r join {T} t on t.fid=r.id where r.maxx>{lo.min()} and r.minx<{lo.max()} and r.maxy>{la.min()} and r.miny<{la.max()}'
    links=[r[0] for r in c.execute(q) if r[0]]
    ex,ny=tr.transform(lo,la);z=np.full(la.size,np.nan,dtype=np.float32)
    for L in links:
        a,x0,y0,s=tile(L);ci=((ex-x0)/s).astype(int);ri=((y0-ny)/s).astype(int)
        ok=(ci>=0)&(ci<a.shape[1])&(ri>=0)&(ri<a.shape[0])&np.isnan(z)
        z[ok]=a[ri[ok],ci[ok]]
    z=z.reshape(NY,NX)
    # line along the break, X from shore
    cl=z[NY//2]
    print(bid,len(links),'tiles  nan%%=%.0f'%(np.isnan(z).mean()*100),' centre:',' '.join('%.1f'%v for v in cl[::10]))
    out[bid]=z
    org[bid]=[round(o[0],6),round(o[1],6),face]
import base64
enc={}
for k,z in out.items():
    q=np.where(np.isnan(z),-32768,np.clip(np.round(z*10),-32000,32000)).astype('<i2')
    enc[k]=base64.b64encode(q.tobytes()).decode()
json.dump({'o':org,'nx':NX,'ny':NY,'dx':DX,'y0':-560,'g':enc,'src':'NOAA BlueTopo 4 m, NAVD88'},open('/tmp/swell/out/bathy.json','w'))
print('bytes',os.path.getsize('/tmp/swell/out/bathy.json'))
