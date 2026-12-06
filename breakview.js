/* BreakView: detailed 3D break + wave-shape cross-section for the California Swell Lab.
   Inputs come from the Swell Lab itself: model(b) (breaking height, period, direction, wind, tide,
   Iribarren number) and bedDepth(b,X,Y,LY) (seafloor). Local frame matches the Swell Lab:
   X = metres offshore along the break's facing bearing, Y = metres alongshore (positive to the right
   looking out to sea). World: x = Y, y = up, z = -X.
   Swell refraction: an eikonal (fast-sweeping) phase field |grad phi| = k(h) over the real seafloor, so
   crests bend and wrap around points and reefs. Shoaling from group speed, breaking where H > 0.78 h. */
(function(){
'use strict';
const D2R=Math.PI/180,G=9.81;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const adiff=(a,b)=>((a-b)%360+540)%360-180;
const cmp=d=>['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(((d%360)+360)%360/22.5)%16];
const hasT=()=>typeof THREE!=='undefined';

/* ---------- extra surveyed grids (e.g. USGS CoNED topobathy) ---------- */
const EXTRA={};
function loadExtra(url){return fetch(url).then(r=>r.ok?r.json():null).then(j=>{if(!j)return;const bin=atob(j.z),n=bin.length/2,a=new Int16Array(n);for(let i=0;i<n;i++)a[i]=(bin.charCodeAt(2*i)|(bin.charCodeAt(2*i+1)<<8))<<16>>16;j.zA=a;EXTRA[j.id]=j;if(S.b&&S.b.id===j.id){S.key='';rebuild()}}).catch(()=>{})}
function extraElev(g,X,Y){const fx=(X-g.x0)/g.dx,fy=(Y-g.y0)/g.dx;if(fx<0||fy<0||fx>g.nx-1||fy>g.ny-1)return NaN;
  const i=Math.min(g.nx-2,Math.floor(fx)),j=Math.min(g.ny-2,Math.floor(fy)),tx=fx-i,ty=fy-j,z=g.zA,n=g.nx;
  return 0.1*(z[j*n+i]*(1-tx)*(1-ty)+z[j*n+i+1]*tx*(1-ty)+z[(j+1)*n+i]*(1-tx)*ty+z[(j+1)*n+i+1]*tx*ty)}

/* ---------- state ---------- */
const S={el:null,R:null,scene:null,cam:null,ctl:null,b:null,m:null,fn:null,key:'',F:null,water:null,far:null,land:null,trees:null,sky:null,
  camMode:'beach',camAnim:null,lips:[],track:null,last:0,simT:0,realT:0,slow:false,lbl:null,inited:false,surfer:null};

/* water depth (m, positive = water) at mean tide, from the best source */
function bed(X,Y){
  const g=EXTRA[S.b.id];
  if(g){const e=extraElev(g,X,Y);if(!isNaN(e))return 0.85-e;
    const ee=extraElev(g,clamp(X,g.x0,g.x0+(g.nx-1)*g.dx),clamp(Y,g.y0,g.y0+(g.ny-1)*g.dx));return 0.85-ee+(X<g.x0?-(g.x0-X)*0.04:(X-g.x0-(g.nx-1)*g.dx)*0.01)}
  return S.fn.bedDepth(S.b,X,Y,1100)}

/* ---------- dispersion ---------- */
function kOf(w,h){const k0=w*w/G;if(h<=0.05)return k0*12;let k=k0/Math.sqrt(Math.tanh(k0*h));for(let n=0;n<3;n++){const t=Math.tanh(k*h);k=k-(G*k*t-w*w)/(G*t+G*k*h*(1-t*t))}return k}
function cgOf(w,k,h){const kh=k*h;return (w/k)/2*(1+2*kh/Math.sinh(Math.min(2*kh,40)))}

/* ---------- swell field over the seafloor ---------- */
function buildField(){
  const b=S.b,m=S.m,dm=m.dom;const T=dm&&dm.Hb>0?dm.T:(m.T||10),dir=dm?dm.dir:b.face;
  const tideOff=(m.tide??0.85)-0.85;const g=EXTRA[b.id];
  const X0=g?Math.max(g.x0+40,-80):-80,X1=g?Math.min(g.x0+(g.nx-1)*g.dx,900):(b.prof==='bigreef'?1100:820);
  const Yh=g?Math.min(-g.y0,g.y0+(g.ny-1)*g.dx)-20:550;const Y0=-Yh,Y1=Yh;
  const dx=5,NX=Math.round((X1-X0)/dx)+1,NY=Math.round((Y1-Y0)/dx)+1,N=NX*NY;
  const w=2*Math.PI/T;
  const h=new Float32Array(N),kA=new Float32Array(N),ph=new Float64Array(N);
  for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const X=X0+i*dx,Y=Y0+j*dx,id=j*NX+i;const d=bed(X,Y)+tideOff;h[id]=d;kA[id]=kOf(w,Math.max(d,0.05))}
  // deep-water direction in local frame (propagation), allow wide wrap
  const th0=clamp(adiff(dir,b.face),-80,80)*D2R;const p0x=-Math.cos(th0),p0y=-Math.sin(th0);
  // fast sweeping eikonal
  const INF=1e12;for(let id=0;id<N;id++)ph[id]=INF;
  let kb=0,nb=0;for(let j=0;j<NY;j++){kb+=kA[j*NX+NX-1];nb++}kb/=nb;
  const seed=(i,j)=>{const id=j*NX+i;if(h[id]<0.08)return;ph[id]=kb*(p0x*(X0+i*dx)+p0y*(Y0+j*dx))};
  for(let j=0;j<NY;j++)seed(NX-1,j);
  if(p0y<-0.05)for(let i=0;i<NX;i++)seed(i,NY-1);else if(p0y>0.05)for(let i=0;i<NX;i++)seed(i,0);
  const upd=(i,j)=>{const id=j*NX+i;if(h[id]<0.08)return;
    const a=Math.min(i>0?ph[id-1]:INF,i<NX-1?ph[id+1]:INF),c=Math.min(j>0?ph[id-NX]:INF,j<NY-1?ph[id+NX]:INF);
    const f=kA[id]*dx;let v;if(Math.abs(a-c)>=f)v=Math.min(a,c)+f;else v=(a+c+Math.sqrt(2*f*f-(a-c)*(a-c)))/2;if(v<ph[id])ph[id]=v};
  for(let it=0;it<3;it++){
    for(let j=0;j<NY;j++)for(let i=0;i<NX;i++)upd(i,j);
    for(let j=0;j<NY;j++)for(let i=NX-1;i>=0;i--)upd(i,j);
    for(let j=NY-1;j>=0;j--)for(let i=0;i<NX;i++)upd(i,j);
    for(let j=NY-1;j>=0;j--)for(let i=NX-1;i>=0;i--)upd(i,j)}
  let pmin=INF;for(let id=0;id<N;id++)if(ph[id]<pmin)pmin=ph[id];
  // direction, shoaling, refraction, wrap loss
  const px=new Float32Array(N),py=new Float32Array(N),Hs=new Float32Array(N);const cg0=G/(2*w);
  for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){const id=j*NX+i;if(h[id]<0.08||ph[id]>=INF){px[id]=p0x;py[id]=p0y;Hs[id]=0;continue}
    const gx=(i<NX-1&&ph[id+1]<INF?ph[id+1]:ph[id])-(i>0&&ph[id-1]<INF?ph[id-1]:ph[id]),gy=(j<NY-1&&ph[id+NX]<INF?ph[id+NX]:ph[id])-(j>0&&ph[id-NX]<INF?ph[id-NX]:ph[id]);
    const L=Math.hypot(gx,gy)||1;px[id]=gx/L;py[id]=gy/L;
    const k=kA[id],hh=Math.max(h[id],0.05),Ks=Math.sqrt(cg0/cgOf(w,k,hh));
    const Kr=Math.sqrt(Math.max(Math.cos(th0),0.2)/Math.max(-px[id],0.2));
    const wrap=Math.pow(clamp(px[id]*p0x+py[id]*p0y,0.12,1),0.8);
    Hs[id]=Ks*Kr*wrap}
  // smooth Hs a little (rays are noisy)
  const Hs2=Hs.slice();for(let j=1;j<NY-1;j++)for(let i=1;i<NX-1;i++){const id=j*NX+i;if(!Hs[id])continue;let s=0,n=0;for(const o of[0,-1,1,-NX,NX]){if(Hs[id+o]){s+=Hs[id+o];n++}}Hs2[id]=s/n}
  // calibrate so the biggest breaker matches the Swell Lab's breaking height
  const target=Math.max(m.Hb,0.05);let lo=0.01,hi=40;const peakFor=s=>{let mx=0,at=-1;for(let id=0;id<N;id++){const hh=h[id];if(hh<0.25||!Hs2[id])continue;if(s*Hs2[id]>=0.78*hh&&0.78*hh>mx){mx=0.78*hh;at=id}}return[mx,at]};
  for(let n=0;n<28;n++){const mid=Math.sqrt(lo*hi);if(peakFor(mid)[0]>target)hi=mid;else lo=mid}
  const sc=Math.sqrt(lo*hi),[pkH,pkId]=peakFor(sc);for(let id=0;id<N;id++)Hs2[id]*=sc;
  const pi=pkId>=0?pkId%NX:Math.round(NX*0.3),pj=pkId>=0?Math.floor(pkId/NX):Math.round(NY/2);
  const Xpk=X0+pi*dx,Ypk=Y0+pj*dx;const side=py[pkId>=0?pkId:0]<0?-1:1;
  // textures: phase split into hi/lo so half floats keep precision
  const d1=new Float32Array(N*4),d2=new Float32Array(N*4);
  for(let id=0;id<N;id++){const p=ph[id]>=INF?0:ph[id]-pmin;const hiV=Math.floor(p/64);d1[id*4]=p-hiV*64;d1[id*4+1]=Hs2[id];d1[id*4+2]=h[id];d1[id*4+3]=hiV;
    d2[id*4]=px[id];d2[id*4+1]=py[id];d2[id*4+2]=kA[id];d2[id*4+3]=0}
  // breaking-zone cells for spray and tracking
  const cand=[];for(let id=0;id<N;id++){const r=Hs2[id]/(0.78*Math.max(h[id],0.05));if(h[id]>0.9&&r>0.8&&r<1.5)cand.push(id)}
  // shoreline X along each row
  const shoreX=new Float32Array(NY);for(let j=0;j<NY;j++){shoreX[j]=X0;for(let i=0;i<NX;i++){if(h[j*NX+i]>0.05){shoreX[j]=X0+i*dx;break}}}
  let xBmax=X0;for(const id of cand){const X=X0+(id%NX)*dx;if(X>xBmax)xBmax=X}
  const BL=[];for(let j=0;j<NY;j++){const Y=Y0+j*dx;let prev=null;
    for(let i=NX-1;i>0;i--){const id=j*NX+i;if(h[id]<0.9||!Hs2[id]||ph[id]>=INF){prev=null;continue}const r=0.9*Hs2[id]/(0.78*h[id]);
      if(r>=1){let X=X0+i*dx,fr=0;if(prev&&prev.r<1){fr=(1-prev.r)/(r-prev.r);X=X0+(i+1-fr)*dx}
        const irr=0.3*Math.sin(Y*0.013+1.7)+0.2*Math.sin(Y*0.031+4.1);BL.push({Y,X,ph:ph[id]-pmin+irr,H:Hs2[id],px:px[id],py:py[id]});break}
      prev={r}}}
  if(side<0)BL.reverse();
  // smooth the line so the camera glides
  const sm5=(k,f)=>{let a=0,n=0;for(let q=-3;q<=3;q++){const e=BL[k+q];if(e&&Math.abs(e.Y-BL[k].Y)<=4*dx){a+=e[f];n++}}return a/n};
  const BLs=BL.map((e,k)=>({Y:e.Y,X:sm5(k,'X'),ph:sm5(k,'ph'),H:sm5(k,'H'),px:sm5(k,'px'),py:sm5(k,'py')}));
  return{X0,X1,Y0,Y1,dx,NX,NY,T,w,dir,tideOff,d1,d2,ph,pmin,h,Hs:Hs2,px,py,kA,cand,shoreX,Xpk,Ypk,side,pkH,xBmax,BL:BLs}}
function fAt(F,X,Y){const fx=clamp((X-F.X0)/F.dx,0,F.NX-1.001),fy=clamp((Y-F.Y0)/F.dx,0,F.NY-1.001);const i=Math.floor(fx),j=Math.floor(fy),tx=fx-i,ty=fy-j,n=F.NX;
  const L=(A)=>A[j*n+i]*(1-tx)*(1-ty)+A[j*n+i+1]*tx*(1-ty)+A[(j+1)*n+i]*(1-tx)*ty+A[(j+1)*n+i+1]*tx*ty;
  const pa=(A)=>{const v=[A[j*n+i],A[j*n+i+1],A[(j+1)*n+i],A[(j+1)*n+i+1]];return v};
  const P=pa(F.ph).map(v=>v>=1e12?F.pmin:v);const phase=P[0]*(1-tx)*(1-ty)+P[1]*tx*(1-ty)+P[2]*(1-tx)*ty+P[3]*tx*ty-F.pmin;
  return{ph:phase,Hs:L(F.Hs),h:L(F.h),px:L(F.px),py:L(F.py),k:L(F.kA)}}

/* half-float packing */
const f32=new Float32Array(1),u32=new Uint32Array(f32.buffer);
function toHalf(v){f32[0]=v;const x=u32[0];let s=(x>>16)&0x8000,e=((x>>23)&0xff)-112,mn=x&0x7fffff;if(e<=0)return s;if(e>=31)return s|0x7c00;return s|(e<<10)|(mn>>13)}
function dataTex(a,w,h){const u=new Uint16Array(a.length);for(let i=0;i<a.length;i++)u[i]=toHalf(a[i]);
  const t=new THREE.DataTexture(u,w,h,THREE.RGBAFormat,THREE.HalfFloatType);t.minFilter=t.magFilter=THREE.LinearFilter;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.needsUpdate=true;return t}

/* ---------- shaders ---------- */
const NOISE=`float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float a=0.5,r=0.0;for(int i=0;i<3;i++){r+=a*vnoise(p);p=p*2.03+vec2(1.7,9.2);a*=0.5;}return r;}
vec3 skyCol(vec3 r,vec3 sun){vec3 hor=vec3(0.78,0.84,0.88),zen=vec3(0.26,0.47,0.78);float y=max(r.y,0.0);vec3 c=mix(hor,zen,pow(y,0.55));
 float sd=max(dot(r,sun),0.0);c+=vec3(1.0,0.9,0.7)*pow(sd,8.0)*0.22;if(r.y<0.0)c=mix(hor*0.9,vec3(0.12,0.22,0.25),min(-r.y*3.0,1.0));return c;}`;
const VS=`attribute vec2 aXY;
uniform sampler2D uF1,uF2;uniform vec4 uDom;uniform float uTime,uPer,uSb,uLip,uShift,uTide;
varying vec3 vW,vNrm;varying vec2 vCS;varying float vB,vLip,vEta,vH,vR,vA,vX;
vec3 wave(vec2 L,out float th,out float bk,out float li,out float r,out float A,out float hh){
 vec2 uv=(L-uDom.xy)/(uDom.zw-uDom.xy);
 float M=smoothstep(0.0,0.05,uv.x)*smoothstep(1.0,0.93,uv.x)*smoothstep(0.0,0.07,uv.y)*smoothstep(1.0,0.93,uv.y);
 if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0)M=0.0;
 vec2 uc=clamp(uv,0.0,1.0);vec4 f1=texture2D(uF1,uc);vec4 f2=texture2D(uF2,uc);
 float phi=f1.r+64.0*f1.a;float Hs=f1.g;hh=f1.b;vec2 p=f2.rg;float pl=length(p);p=pl>0.01?p/pl:vec2(-1.0,0.0);float k=max(f2.b,0.004);
 th=phi-6.2831853/uPer*uTime+0.3*sin(L.y*0.013+1.7)+0.2*sin(L.y*0.031+4.1);
 float Gs=0.6+0.4*pow(0.5+0.5*cos(th/6.0+0.9),1.6);
 float H=Hs*Gs;float hb=max(hh,0.03);
 r=H/(0.78*hb)*uShift;
 float q=(r-1.08)/0.14;float lb=exp(-q*q);
 float S=r<1.0?mix(0.2,uSb,smoothstep(0.35,1.0,r)):mix(uSb,0.62,smoothstep(1.05,1.7,r));
 float pk=r<1.0?mix(1.0,4.0,smoothstep(0.35,1.0,r)):mix(4.0,2.4,smoothstep(1.05,1.7,r));
 bk=smoothstep(1.0,1.35,r)*M;
 float Hl=r<1.0?H:min(H,(0.78-0.25*smoothstep(1.0,2.5,r))*hb);
 Hl*=smoothstep(0.02,0.6,hh);
 A=0.5*Hl*M;
 float f=pow(0.5+0.5*cos(th),6.0);float Lp=uLip*lb;
 float amp=smoothstep(0.03,0.5,A);
 float hor=(-(S/k)*sin(th)+(Lp/k)*f)*amp;
 float y=2.0*A*(pow(0.5+0.5*cos(th),pk)-0.5/sqrt(pk));
 float turb=sin(L.y*0.37+uTime*1.9)*sin(L.x*0.41-uTime*1.3)+0.6*sin(L.y*0.83-L.x*0.57+uTime*2.7);y+=bk*A*0.13*turb;
 li=lb*f*M;
 return vec3(p.y*hor,y,-p.x*hor);}
void main(){float th,bk,li,r,A,hh,a1,a2,a3,a4,a5,a6,b1,b2,b3,b4,b5,b6;
 vec3 D=wave(aXY,th,bk,li,r,A,hh);float e=0.7;
 vec3 D1=wave(aXY+vec2(0.0,e),a1,a2,a3,a4,a5,a6);vec3 D2=wave(aXY+vec2(e,0.0),b1,b2,b3,b4,b5,b6);
 vec3 p0=position+D,p1=position+vec3(e,0.0,0.0)+D1,p2=position+vec3(0.0,0.0,-e)+D2;
 p0.y+=uTide;
 vNrm=normalize(cross(p1-p0,p2-p0));vW=p0;vCS=vec2(cos(th),sin(th));vB=bk;vLip=li;vEta=2.0*pow(0.5+0.5*cos(th),3.0)-1.0;vH=hh;vR=r;vA=A;vX=aXY.x;
 gl_Position=projectionMatrix*viewMatrix*vec4(p0,1.0);}`;
const FS=NOISE+`uniform vec3 uSun,uFog;uniform vec2 uWD;uniform float uChop,uOff,uWC,uT2,uFogD;
varying vec3 vW,vNrm;varying vec2 vCS;varying float vB,vLip,vEta,vH,vR,vA,vX;
void main(){vec3 V=cameraPosition-vW;float dist=length(V);V/=dist;vec3 N=normalize(vNrm);if(dot(N,V)<0.0)N=-N;
 float amt=uChop*mix(1.0,0.3+0.7*smoothstep(0.0,500.0,vX),max(uOff,0.0));vec2 p=vW.xz;vec2 g=vec2(0.0);float k=0.55,a=amt;
 for(int i=0;i<7;i++){float fi=float(i);float ang=(fi-3.0)*0.45+0.25*sin(fi*2.3);float c=cos(ang),sn=sin(ang);
  vec2 dir=vec2(c*uWD.x-sn*uWD.y,sn*uWD.x+c*uWD.y);g+=dir*a*cos(k*dot(dir,p)-sqrt(9.8*k)*uT2+fi*1.7)*exp(-dist*k*0.0035);k*=1.55;a*=0.85;}
 g+=vec2(0.022*cos(0.21*p.x+0.12*p.y-1.3*uT2),0.018*cos(0.17*p.y-0.09*p.x-1.1*uT2+1.0))*exp(-dist*0.0015);
 vec2 q=p*0.35+uWD*uT2*0.6;g+=(vec2(vnoise(q),vnoise(q+17.3))-0.5)*amt*0.9*exp(-dist*0.004);
 vec2 q2=p*0.8+uT2*vec2(0.3,0.2);g+=(vec2(vnoise(q2),vnoise(q2+5.1))-0.5)*clamp(vB,0.0,1.0)*0.8*exp(-dist*0.003);
 vec3 Nd=normalize(N+vec3(-g.x,0.0,-g.y));if(dot(Nd,V)<0.02)Nd=normalize(Nd+V*(0.02-dot(Nd,V)));
 float fres=0.02+0.98*pow(1.0-max(dot(Nd,V),0.0),5.0);vec3 Rr=reflect(-V,Nd);vec3 refl=skyCol(Rr,uSun);
 vec3 body=mix(vec3(0.07,0.24,0.23),vec3(0.02,0.10,0.16),smoothstep(1.0,14.0,vH));
 body=mix(body,vec3(0.17,0.18,0.14),smoothstep(1.2,0.0,vH)*0.55);body*=0.55+0.6*max(dot(Nd,uSun),0.0);
 body*=0.84+0.3*vEta*smoothstep(0.15,0.8,vA);float th=atan(vCS.y,vCS.x);
 body*=1.0-0.28*smoothstep(0.0,0.5,th)*smoothstep(2.6,1.0,th)*(1.0-vB)*smoothstep(0.3,1.0,vA);
 float back=pow(max(dot(-V,uSun),0.0),2.0);
 body+=vec3(0.05,0.30,0.23)*smoothstep(0.3,1.0,vEta)*(0.35+1.3*vLip+0.8*back)*(1.0-vB)*smoothstep(0.25,1.0,vA);
 vec3 col=mix(body,refl,fres);col+=vec3(1.0,0.95,0.85)*(pow(max(dot(Rr,uSun),0.0),400.0)*3.0+pow(max(dot(Rr,uSun),0.0),40.0)*0.1);
 float front=th>0.0?smoothstep(1.1,0.0,th):exp(th*1.3);float inten=vB*(0.28+0.72*exp(-max(vR-1.0,0.0)*1.1));
 float lq=(vR-1.18)/0.12;float lipF=exp(-lq*lq)*smoothstep(-0.7,-0.1,th)*smoothstep(0.6,0.15,th)*step(0.05,vA);
 float raw=inten*front*1.25+vB*0.2*(0.4+0.6*exp(-max(vR-1.0,0.0)))+lipF*0.7+smoothstep(0.5,0.0,vH)*0.5*step(-0.5,vH);
 float n1=fbm(vW.xz*0.12+vec2(uT2*0.05,0.0)),n2=vnoise(vW.xz*0.7-uT2*0.2),n3=vnoise(vW.xz*1.7+vec2(0.0,uT2*0.15));
 float foam=smoothstep(0.3,0.75,raw*(0.35+1.1*n1)+(n2-0.5)*0.45*min(raw,1.0));foam*=mix(smoothstep(0.25,0.55,n3),1.0,smoothstep(0.75,1.15,raw));
 foam+=uWC*smoothstep(0.55,1.0,vEta)*step(vR,0.9)*smoothstep(0.7,0.88,fbm(vW.xz*0.08+uT2*0.1));foam=clamp(foam,0.0,1.0);
 col=mix(col,vec3(0.93,0.96,0.97)*(0.62+0.38*max(dot(N,uSun),0.0))*(0.86+0.14*n2),foam);
 col=mix(col,uFog,1.0-exp(-dist*uFogD));gl_FragColor=vec4(col,1.0);}`;

/* ---------- renderer ---------- */
let WU=null;const NP=3000;let PP,PV,PL,PM,PZ,PS,PA,PG,pi=0;
function init(el){
  S.el=el;el.innerHTML='';
  const R=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});R.setPixelRatio(Math.min(devicePixelRatio||1,1.5));el.appendChild(R.domElement);
  R.domElement.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  const sc=new THREE.Scene();const FOG=new THREE.Color(0.78,0.84,0.88);sc.fog=new THREE.FogExp2(FOG,0.00018);
  const cam=new THREE.PerspectiveCamera(50,1,0.4,30000);
  const sun=new THREE.Vector3(0,0.5,-1).normalize();
  sc.add(new THREE.HemisphereLight(0xbcd4ee,0x6b5a45,0.62));const dl=new THREE.DirectionalLight(0xfff1dc,1);sc.add(dl);
  WU={uF1:{value:null},uF2:{value:null},uDom:{value:new THREE.Vector4()},uTime:{value:0},uPer:{value:12},uSb:{value:1},uLip:{value:0.4},uShift:{value:1},uTide:{value:0},
    uSun:{value:sun},uFog:{value:FOG},uWD:{value:new THREE.Vector2(0,1)},uChop:{value:0.05},uOff:{value:0},uWC:{value:0},uT2:{value:0},uFogD:{value:0.00018}};
  S.wMat=new THREE.ShaderMaterial({uniforms:WU,vertexShader:VS,fragmentShader:FS,side:THREE.DoubleSide});
  S.sky=new THREE.Mesh(new THREE.SphereGeometry(20000,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{uSun:{value:sun},uFog:{value:FOG}},
    vertexShader:`varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:NOISE+`uniform vec3 uSun,uFog;varying vec3 vD;void main(){vec3 d=normalize(vD);vec3 c=skyCol(d,uSun);float s=max(dot(d,uSun),0.0);c+=vec3(1.0,0.95,0.85)*smoothstep(0.9996,0.9999,s);c=mix(c,uFog,exp(-max(d.y,0.0)*14.0));gl_FragColor=vec4(c,1.0);}`}));
  S.sky.renderOrder=-1;sc.add(S.sky);
  PP=new Float32Array(NP*3);PV=new Float32Array(NP*3);PL=new Float32Array(NP);PM=new Float32Array(NP);PZ=new Float32Array(NP);PS=new Float32Array(NP);PA=new Float32Array(NP);
  for(let i=0;i<NP;i++)PP[i*3+1]=-999;
  PG=new THREE.BufferGeometry();PG.setAttribute('position',new THREE.BufferAttribute(PP,3));PG.setAttribute('aSize',new THREE.BufferAttribute(PS,1));PG.setAttribute('aAlpha',new THREE.BufferAttribute(PA,1));
  S.pU={uScale:{value:500},uFog:{value:FOG},uFogD:{value:0.00018}};
  const pts=new THREE.Points(PG,new THREE.ShaderMaterial({uniforms:S.pU,transparent:true,depthWrite:false,
    vertexShader:`attribute float aSize,aAlpha;uniform float uScale;varying float vA,vDist;void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=clamp(aSize*uScale/-mv.z,1.0,140.0);vA=aAlpha;vDist=-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform vec3 uFog;uniform float uFogD;varying float vA,vDist;void main(){vec2 c=gl_PointCoord-0.5;float r=dot(c,c)*4.0;if(r>1.0)discard;float a=(1.0-r)*(1.0-r)*vA;gl_FragColor=vec4(mix(vec3(0.96,0.98,1.0),uFog,1.0-exp(-vDist*uFogD)),a*0.45);}`}));
  pts.frustumCulled=false;sc.add(pts);
  // surfer for scale (1.75 m)
  const sf=new THREE.Group(),bm=new THREE.MeshLambertMaterial({color:0x111417});const b1=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.26,0.95,8),bm);b1.position.y=0.55;const hd=new THREE.Mesh(new THREE.SphereGeometry(0.14,8,6),bm);hd.position.y=1.15;
  const bd=new THREE.Mesh(new THREE.BoxGeometry(0.55,0.08,2),new THREE.MeshLambertMaterial({color:0xe9e4d6}));bd.position.y=0.06;sf.add(b1,hd,bd);sc.add(sf);S.surfer=sf;
  const ctl=new THREE.OrbitControls(cam,R.domElement);ctl.enableDamping=true;ctl.dampingFactor=0.08;ctl.maxPolarAngle=1.62;ctl.minDistance=2;ctl.maxDistance=5000;
  ctl.addEventListener('start',()=>{if(S.camMode==='close'||S.camMode==='curl'){S.camMode='free';ctl.update();document.querySelectorAll('[data-cam]').forEach(b=>b.classList.remove('on'))}});
  Object.assign(S,{R,scene:sc,cam,ctl,sun,dl,FOG});
  new ResizeObserver(()=>resize()).observe(el);resize();S.inited=true}
function resize(){if(!S.R)return;const w=S.el.clientWidth,h=S.el.clientHeight;if(!w||!h)return;S.R.setSize(w,h,false);S.cam.aspect=w/h;S.cam.fov=w<h?62:50;S.cam.updateProjectionMatrix();S.pU.uScale.value=h*S.R.getPixelRatio()*0.5/Math.tan(S.cam.fov*D2R/2)}

/* local (X,Y) bearing helpers: bearing -> world xz unit */
const bearW=(bearing,face)=>{const a=(bearing-face)*D2R;return[Math.sin(a),-Math.cos(a)]};

function disposeObj(o){if(!o)return;S.scene.remove(o);o.traverse(c=>{if(c.geometry)c.geometry.dispose();if(c.material&&c.material!==S.wMat)c.material.dispose()})}
function range(segs){const o=[];for(const[a,b,st]of segs)for(let v=a;v<b-1e-6;v+=st)o.push(v);o.push(segs[segs.length-1][1]);return o}
function gridIdx(cols,rows,skip){const idx=[];for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){if(skip&&skip(i,j))continue;const a=j*cols+i,b=a+1,c=a+cols,d=c+1;idx.push(a,c,b,b,c,d)}return idx}

function rebuild(){
  if(!S.b)return;const F=buildField();S.F=F;
  WU.uF1.value&&WU.uF1.value.dispose();WU.uF2.value&&WU.uF2.value.dispose();
  WU.uF1.value=dataTex(F.d1,F.NX,F.NY);WU.uF2.value=dataTex(F.d2,F.NX,F.NY);WU.uDom.value.set(F.X0,F.Y0,F.X1,F.Y1);WU.uPer.value=F.T;WU.uTide.value=F.tideOff;
  // near water mesh: dense through the surf zone
  disposeObj(S.water);disposeObj(S.far);disposeObj(S.land);disposeObj(S.trees);
  const xd=Math.min(F.X1-10,Math.max(F.xBmax+60,160));
  const Xs=range([[F.X0+2,xd,1.5],[xd,F.X1,5]]),Ys=range([[F.Y0,F.Y1,3]]);
  {const n=Xs.length*Ys.length,pos=new Float32Array(n*3),xy=new Float32Array(n*2);let k=0;
   for(let j=0;j<Ys.length;j++)for(let i=0;i<Xs.length;i++){pos[k*3]=Ys[j];pos[k*3+2]=-Xs[i];xy[k*2]=Xs[i];xy[k*2+1]=Ys[j];k++}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('aXY',new THREE.BufferAttribute(xy,2));
   g.setIndex(gridIdx(Xs.length,Ys.length));const m=new THREE.Mesh(g,S.wMat);m.frustumCulled=false;S.scene.add(m);S.water=m}
  // far ocean ring
  {const fx=range([[-400,F.X0,50],[F.X0,F.X1,40],[F.X1,12000,400]]),fy=range([[-9000,F.Y0,400],[F.Y0,F.Y1,40],[F.Y1,9000,400]]);
   const n=fx.length*fy.length,pos=new Float32Array(n*3),xy=new Float32Array(n*2);let k=0;
   for(let j=0;j<fy.length;j++)for(let i=0;i<fx.length;i++){pos[k*3]=fy[j];pos[k*3+1]=-0.05;pos[k*3+2]=-fx[i];xy[k*2]=fx[i];xy[k*2+1]=fy[j];k++}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('aXY',new THREE.BufferAttribute(xy,2));
   g.setIndex(gridIdx(fx.length,fy.length,(i,j)=>fx[i]>=F.X0+3&&fx[i+1]<=F.X1-3&&fy[j]>=F.Y0+3&&fy[j+1]<=F.Y1-3));
   const m=new THREE.Mesh(g,S.wMat);m.frustumCulled=false;S.scene.add(m);S.far=m}
  // land and seafloor
  {const lx=range([[-1500,-400,50],[-400,Math.min(F.X1,F.xBmax+200),3]]),ly=range([[-3000,F.Y0,100],[F.Y0,F.Y1,4],[F.Y1,3000,100]]);
   const n=lx.length*ly.length,pos=new Float32Array(n*3),col=new Float32Array(n*3);let k=0;
   for(let j=0;j<ly.length;j++)for(let i=0;i<lx.length;i++){const X=lx[i],Y=clamp(ly[j],F.Y0-200,F.Y1+200);let d=bed(X,Y);
     if(X<-300){const d0=bed(-300,Y);d=d0+(X+300)*0.03-Math.max(0,-X-500)*0.06*(0.6+0.4*Math.sin(ly[j]/400))}
     const e=-d;pos[k*3]=ly[j];pos[k*3+1]=e;pos[k*3+2]=-X;
     const c=e<-0.8?[0.30,0.30,0.25]:e<0.6?(S.b.prof==='beach'||S.b.prof==='canyon'?[0.62,0.55,0.42]:[0.44,0.41,0.36]):e<4?(S.b.prof==='beach'||S.b.prof==='canyon'?[0.78,0.70,0.54]:[0.52,0.49,0.43]):e<12?[0.42,0.44,0.30]:[0.36,0.38,0.26];
     const nz=0.9+0.2*Math.sin(ly[j]*0.37+X*0.53)*Math.cos(X*0.21);col[k*3]=c[0]*nz;col[k*3+1]=c[1]*nz;col[k*3+2]=c[2]*nz;k++}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));
   g.setIndex(gridIdx(lx.length,ly.length));g.computeVertexNormals();
   const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true}));m.frustumCulled=false;S.scene.add(m);S.land=m;
   // a few trees on higher ground
   const NT=160,tr=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshLambertMaterial({color:0xffffff}),NT);const M=new THREE.Matrix4(),q=new THREE.Quaternion(),Sv=new THREE.Vector3(),Pv=new THREE.Vector3();let placed=0;
   for(let t=0;t<NT*6&&placed<NT;t++){const X=-40-Math.random()*700,Y=F.Y0+Math.random()*(F.Y1-F.Y0);const e=-bed(X,Y);if(e<5)continue;const hh=5+Math.random()*7;
     Pv.set(Y,e+hh*0.5,-X);Sv.set(3+Math.random()*3,hh*0.6,3+Math.random()*3);M.compose(Pv,q,Sv);tr.setMatrixAt(placed,M);tr.setColorAt(placed,new THREE.Color().setHSL(0.24+Math.random()*0.08,0.3,0.18+Math.random()*0.08));placed++}
   tr.count=placed;S.scene.add(tr);S.trees=tr}
  // sun: winter-afternoon from the south, ~35 deg up
  const sw=bearW(200,S.b.face);S.sun.set(sw[0]*0.82,0.57,sw[1]*0.82).normalize();S.dl.position.copy(S.sun);
  for(let i=0;i<NP;i++){PL[i]=0;PP[i*3+1]=-999}
  S.fol=null;S.fpos=null;
  setCam(S.camMode==='free'?'beach':S.camMode,true)}

/* wind & lip shape from the Swell Lab's wind */
function applyWind(){
  const w=S.m.w||{s:0,d:0},kt=w.s*1.944;const towards=w.d+180;const wv=bearW(towards,S.b.face);
  const off=Math.cos(adiff(w.d,(S.b.face+180)%360)*D2R);const wn=Math.min(kt/20,1.25),mm=Math.min(wn*1.5,1),on=Math.max(0,-off),of=Math.max(off,0);
  S.wind={kt,off,wv,wn};
  WU.uSb.value=clamp(1+0.22*off*mm-0.1*wn*on-0.05*wn*(1-Math.abs(off)),0.72,1.22);WU.uLip.value=clamp(0.4+0.3*off*mm-0.12*wn*(1-of),0.05,0.72);
  WU.uShift.value=1+0.1*on*Math.min(wn,1)-0.06*of*Math.min(wn,1);
  WU.uChop.value=0.012+0.3*wn*(1-0.5*of);WU.uOff.value=off;WU.uWC.value=sm(0.45,1,wn)*(1-0.8*of);if(kt>0.5)WU.uWD.value.set(wv[0],wv[1]);
  // xi from the Swell Lab sets how far the lip throws
  const xi=S.m.xi||0.5;WU.uLip.value*=clamp(0.5+xi*0.7,0.35,1.6);WU.uSb.value=clamp(WU.uSb.value*(0.85+0.2*clamp(xi,0,1.5)),0.7,1.25)}

/* ---------- cameras ---------- */
const v3=(Y,y,X)=>new THREE.Vector3(Y,y,-X);
function landY(X,Y){return Math.max(0.3,-bed(X,Y))}
function camPreset(k){const F=S.F,s=F.side,Yp=F.Ypk,Xp=F.Xpk;
  if(k==='beach'){const off=S.b.prof==='point'?240:110;const Yc=clamp(Yp+s*off,F.Y0+40,F.Y1-40);const j=clamp(Math.round((Yc-F.Y0)/F.dx),0,F.NY-1);const Xs=F.shoreX[j]-3;return[v3(Yc,landY(Xs,Yc)+1.7,Xs),v3(Yp-s*(S.b.prof==='point'?40:10),0.8,Xp+35)]}
  if(k==='lineup')return[v3(Yp+s*25,1.6,Xp+55),v3(Yp+s*140,0.6,Xp-15)];
  if(k==='air')return[v3(Yp+s*160,240,Xp+480),v3(Yp,0,Xp-20)];
  return null}
function setCam(k,instant){S.camMode=k;S.fol=null;S.fpos=null;S.fs=null;S.fdir=null;document.querySelectorAll('[data-cam]').forEach(b=>b.classList.toggle('on',b.dataset.cam===k));
  const p=camPreset(k);if(!p){S.camAnim=null;return}
  if(instant){S.cam.position.copy(p[0]);S.ctl.target.copy(p[1]);S.ctl.update();S.camAnim=null}else S.camAnim={p0:S.cam.position.clone(),t0:S.ctl.target.clone(),p1:p[0],t1:p[1],k:0}}

/* ---------- spray + lip tracking ---------- */
function emit(x,y,z,vx,vy,vz,life,size){const i=pi;pi=(pi+1)%NP;PP[i*3]=x;PP[i*3+1]=y;PP[i*3+2]=z;PV[i*3]=vx;PV[i*3+1]=vy;PV[i*3+2]=vz;PL[i]=life;PM[i]=life;PZ[i]=size}
function stepParticles(t,dt){const F=S.F,W=S.wind,c=F.cand;if(!c.length)return;const om=2*Math.PI/F.T,ms=W.kt*0.514,offF=Math.max(W.off,0)*Math.min(W.wn*1.5,1);
  const nS=Math.round(90*dt*60),lips=[];
  for(let n=0;n<nS;n++){const id=c[(Math.random()*c.length)|0],i=id%F.NX,j=(id/F.NX)|0;const X=F.X0+i*F.dx+(Math.random()-0.5)*F.dx,Y=F.Y0+j*F.dx+(Math.random()-0.5)*F.dx;
    const f=fAt(F,X,Y);const th=f.ph-om*t+0.3*Math.sin(Y*0.013+1.7)+0.2*Math.sin(Y*0.031+4.1);const Gs=0.6+0.4*Math.pow(0.5+0.5*Math.cos(th/6+0.9),1.6);
    const H=f.Hs*Gs,r=H/(0.78*Math.max(f.h,0.05))*WU.uShift.value;const tw=Math.atan2(Math.sin(th),Math.cos(th));
    if(r>0.98&&r<1.3&&tw>-0.35&&tw<0.3){const wx=f.py,wz=-f.px,fw=WU.uLip.value/Math.max(f.k,0.01);const x=Y+wx*fw,z=-X+wz*fw,y=H*0.48+F.tideOff;
      lips.push([x,y,z,H,wx,wz]);
      if(Math.random()<0.25+offF*1.2+W.wn*0.3){const cnt=1+Math.round(offF*3*H/2);for(let q=0;q<cnt;q++){const up=(1.5+Math.random()*2.5)*(0.6+offF*1.4)*Math.min(1.6,Math.sqrt(H/2));
        emit(x+(Math.random()-0.5)*3,y,z+(Math.random()-0.5)*3,W.wv[0]*ms*0.45+wx*2,up,W.wv[1]*ms*0.45+wz*2,1.4+Math.random()*1.8,0.8+Math.random()*1.6*Math.min(2,H/2))}}}
    if(r>1.25&&r<1.8&&tw>-0.1&&tw<0.5&&Math.random()<0.2)emit(Y,H*0.3+F.tideOff,-X,W.wv[0]*ms*0.3+f.py*3,1+Math.random()*2.5*(H/2),W.wv[1]*ms*0.3-f.px*3,1.2+Math.random()*1.5,1+Math.random()*1.6*Math.min(2,H/2))}
  const wx=W.wv[0]*ms*0.8,wz=W.wv[1]*ms*0.8,dr=Math.min(dt*0.8,1);
  for(let i=0;i<NP;i++){if(PL[i]<=0){PA[i]=0;continue}PL[i]-=dt;PV[i*3]+=(wx-PV[i*3])*dr;PV[i*3+2]+=(wz-PV[i*3+2])*dr;PV[i*3+1]-=4.5*dt;
    PP[i*3]+=PV[i*3]*dt;PP[i*3+1]+=PV[i*3+1]*dt;PP[i*3+2]+=PV[i*3+2]*dt;const f=PL[i]/PM[i];PA[i]=Math.min(1,(1-f)*6)*f;PS[i]=PZ[i]*(1+(1-f)*1.8);if(PP[i*3+1]<-2)PL[i]=0}
  PG.attributes.position.needsUpdate=true;PG.attributes.aSize.needsUpdate=true;PG.attributes.aAlpha.needsUpdate=true;
}
function followCam(dt,t){
  if(S.camMode!=='close'&&S.camMode!=='curl')return;const F=S.F,BL=F.BL;if(!BL||BL.length<4)return;
  // crest m sits where phase - w t = 2 pi m along the break line; ride one crest down the line
  const om=2*Math.PI/F.T,v=k=>(BL[k].ph-om*t)/(2*Math.PI);let best=null;
  for(let k=0;k<BL.length-1;k++){if(Math.abs(BL[k+1].Y-BL[k].Y)>3*F.dx)continue;const a=v(k),b=v(k+1);const fa=Math.floor(a),fb=Math.floor(b);if(fa===fb)continue;
    const m=Math.max(fa,fb),fr=(m-a)/(b-a);if(fr<0||fr>1)continue;const sPos=k+fr;
    if(S.fol&&m===S.fol.m){best={m,s:sPos};break}
    if(!best||sPos<best.s)best={m,s:sPos}}
  if(!best)return;
  const cut=!S.fol||best.m!==S.fol.m;S.fol=best;
  // ride no faster than a surfer (about 10 m/s); closeout sections race ahead without dragging the camera
  if(cut||S.fs==null)S.fs=best.s;else{const k0=Math.min(BL.length-2,Math.max(0,Math.floor(S.fs)));const seg=Math.hypot(BL[k0+1].X-BL[k0].X,BL[k0+1].Y-BL[k0].Y)||F.dx;
    const mx=10*dt/seg;S.fs+=clamp(best.s-S.fs,-mx,mx)}
  const k=Math.min(BL.length-2,Math.floor(S.fs)),f=S.fs-k,A=BL[k],B=BL[k+1],L=(p)=>A[p]+(B[p]-A[p])*f;
  const X=L('X'),Y=L('Y'),H=Math.max(L('H'),0.4)*0.95,pxl=L('px'),pyl=L('py');
  // world: propagation (shoreward) and crest tangent pointing down the line (peel direction)
  let wx=pyl,wz=-pxl;const pl=Math.hypot(wx,wz)||1;wx/=pl;wz/=pl;
  const k2=Math.min(BL.length-1,k+9),k1=Math.max(0,k-9);let tx=BL[k2].Y-BL[k1].Y,tz=-(BL[k2].X-BL[k1].X);let tl=Math.hypot(tx,tz)||1;tx/=tl;tz/=tl;
  // slow-turning frame: direction changes ease in over ~0.7 s
  if(cut||!S.fdir){S.fdir=[tx,tz,wx,wz]}else{const a=1-Math.exp(-dt/0.7);S.fdir[0]+=(tx-S.fdir[0])*a;S.fdir[1]+=(tz-S.fdir[1])*a;S.fdir[2]+=(wx-S.fdir[2])*a;S.fdir[3]+=(wz-S.fdir[3])*a}
  tl=Math.hypot(S.fdir[0],S.fdir[1])||1;tx=S.fdir[0]/tl;tz=S.fdir[1]/tl;const wl=Math.hypot(S.fdir[2],S.fdir[3])||1;wx=S.fdir[2]/wl;wz=S.fdir[3]/wl;
  const cx=Y,cz=-X,y0=F.tideOff;let pos,look;
  if(S.camMode==='close'){pos=[cx+tx*18+wx*11,y0+H*0.75+1.6,cz+tz*18+wz*11];look=[cx-tx*2,y0+H*0.45,cz-tz*2]}
  else{pos=[cx+wx*(H*0.6+1.0)-tx*2.5,y0+H*0.3+0.35,cz+wz*(H*0.6+1.0)-tz*2.5];look=[cx+tx*40+wx*2,y0+H*0.3,cz+tz*40+wz*2]}
  if(cut||!S.fpos){S.fpos=pos.slice();S.flook=look.slice()}else{const a=1-Math.exp(-dt/0.18);for(let q=0;q<3;q++){S.fpos[q]+=(pos[q]-S.fpos[q])*a;S.flook[q]+=(look[q]-S.flook[q])*a}}
  S.cam.position.set(...S.fpos);S.cam.lookAt(...S.flook);S.ctl.target.set(...S.flook)}

/* ---------- public: build / frame ---------- */
function build(el,b,m,fn){
  if(!hasT()||!THREE.OrbitControls)return false;
  S.fn=fn;S.lbl=fn.lbl;
  if(!S.inited||S.el!==el)init(el);
  bindCams();
  const dm=m.dom;const key=[b.id,dm?dm.T.toFixed(1):'',dm?Math.round(dm.dir):'',m.Hb.toFixed(2),(m.tide??0).toFixed(2),EXTRA[b.id]?'x':''].join('|');
  S.b=b;S.m=m;applyWind();
  if(key!==S.key){S.key=key;if(m.Hb<0.08){S.F=null}else rebuild()}
  label();return true}
function label(){if(!S.lbl)return;const m=S.m,b=S.b;if(!S.F||m.Hb<0.08){S.lbl.textContent='Flat. Load a bigger swell or a buoy reading to see it break.';return}
  const F=S.F,ft=m.Hb*3.281,kind=m.xi<0.4?'spilling':m.xi<0.75?'plunging':m.xi<2?'barreling':'surging';
  const src=EXTRA[b.id]?'USGS CoNED seafloor':(b.grid?'NOAA BlueTopo seafloor':'typical seafloor (not surveyed)');
  S.lbl.textContent=`${ft.toFixed(1)} ft ${kind} · ${Math.round(F.T)} s from ${Math.round(F.dir)}° ${cmp(F.dir)} · wind ${cmp(m.w.d)} ${Math.round(m.w.s*1.944)} kt · breaks ${Math.round(F.Xpk-F.shoreX[Math.round((F.Ypk-F.Y0)/F.dx)])} m from shore · ${src}`}
let camsBound=false;function bindCams(){if(camsBound)return;camsBound=true;document.querySelectorAll('[data-cam]').forEach(bt=>bt.addEventListener('click',e=>{e.stopImmediatePropagation();if(S.F)setCam(bt.dataset.cam)},true))}
function frame(now){if(!S.inited||!S.F){if(S.R){S.R.setClearColor(0xa9d3e6);S.R.clear()}return}
  const dtR=Math.min((now-(S.last||now))/1000,0.05);S.last=now;const dt=dtR*(S.slow?0.35:1);S.simT+=dt;S.realT+=dt;
  const tW=S.simT%(6*S.F.T*20);WU.uTime.value=tW;WU.uT2.value=S.realT%2000;
  if(dt>0)stepParticles(tW,dt);
  if(S.camAnim){const a=S.camAnim;a.k=Math.min(1,a.k+dtR/1.4);const e=a.k<0.5?2*a.k*a.k:1-((-2*a.k+2)**2)/2;S.cam.position.lerpVectors(a.p0,a.p1,e);S.ctl.target.lerpVectors(a.t0,a.t1,e);if(a.k>=1)S.camAnim=null}
  followCam(dtR,tW);
  // surfer sits on the shoulder of the peak
  if(S.surfer){const F=S.F,Y=F.Ypk+F.side*35,X=F.Xpk+18,f=fAt(F,X,Y),om=2*Math.PI/F.T,th=f.ph-om*tW;S.surfer.position.set(Y,0.5*f.Hs*0.8*Math.cos(th)+F.tideOff-0.15,-X);S.surfer.rotation.y=Math.atan2(-f.py,f.px)}
  if(S.camMode!=='close'&&S.camMode!=='curl')S.ctl.update();S.sky.position.copy(S.cam.position);S.R.render(S.scene,S.cam)}

/* ---------- wave-shape cross-section ---------- */
const SH={ex:1,last:0,t:0};
function drawShape(c,now){
  const r=c.getBoundingClientRect(),dpr=devicePixelRatio||1,Wd=Math.max(1,Math.round(r.width)),Hd=Math.max(1,Math.round(r.height));
  if(c.width!==Wd*dpr||c.height!==Hd*dpr){c.width=Wd*dpr;c.height=Hd*dpr}const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);
  const dk=matchMedia('(prefers-color-scheme: dark)').matches&&document.documentElement.dataset.theme!=='light'||document.documentElement.dataset.theme==='dark';
  const ink=dk?'#e4eff2':'#0f2c3a',mute=dk?'#93acb8':'#567180';
  const sky=x.createLinearGradient(0,0,0,Hd);sky.addColorStop(0,dk?'#0d2633':'#dcecf3');sky.addColorStop(1,dk?'#081a24':'#f6f8f7');x.fillStyle=sky;x.fillRect(0,0,Wd,Hd);
  const F=S.F,m=S.m;if(!F||!m||m.Hb<0.08){x.fillStyle=mute;x.font='600 14px Archivo,sans-serif';x.fillText('Flat right now: no breaking wave to draw.',14,28);return}
  const dtR=Math.min((now-(SH.last||now))/1000,0.05);SH.last=now;SH.t+=dtR*(S.slow?0.35:1);
  // transect: from 2.2 wavelengths outside the peak in to the shoreline, along the local wave direction at the peak
  const p0=fAt(F,F.Xpk,F.Ypk);const L=2*Math.PI/Math.max(p0.k,0.01);const dl=Math.hypot(p0.px,p0.py)||1,ux=p0.px/dl,uy=p0.py/dl;
  const s0=-Math.max(2.2*L,140);let s1=20;for(let s=0;s<600;s+=4){const f=fAt(F,F.Xpk+ux*s,F.Ypk+uy*s);if(f.h<0.15||F.Xpk+ux*s<F.X0+5){s1=s+12;break}s1=s}const n=520;const om=2*Math.PI/F.T,t=S.simT||SH.t;
  const pts=[],bedP=[];let ymin=0,ymax=0;
  const Sb=WU.uSb.value,Lip=WU.uLip.value,sh=WU.uShift.value;
  for(let q=0;q<=n;q++){const s=s0+(s1-s0)*q/n;const X=F.Xpk+ux*s,Y=F.Ypk+uy*s;const f=fAt(F,X,Y);
    const th=f.ph-om*t+0.3*Math.sin(Y*0.013+1.7)+0.2*Math.sin(Y*0.031+4.1),Gs=1;
    const H=f.Hs*Gs,hb=Math.max(f.h,0.03),rr=H/(0.78*hb)*sh;const qq=(rr-1.08)/0.14,lb=Math.exp(-qq*qq);
    const Sx=rr<1?0.2+(Sb-0.2)*sm(0.35,1,rr):Sb+(0.62-Sb)*sm(1.05,1.7,rr),pk=rr<1?1+3*sm(0.35,1,rr):4-1.6*sm(1.05,1.7,rr);
    let Hl=rr<1?H:Math.min(H,(0.78-0.25*sm(1,2.5,rr))*hb);Hl*=sm(0.02,0.6,f.h);const A=0.5*Hl,k=Math.max(f.k,0.004),ff=Math.pow(0.5+0.5*Math.cos(th),6),amp=sm(0.03,0.5,A);
    const hor=(-(Sx/k)*Math.sin(th)+(Lip*lb/k)*ff)*amp;const y=2*A*(Math.pow(0.5+0.5*Math.cos(th),pk)-0.5/Math.sqrt(pk))+F.tideOff;
    const proj=(f.px*ux+f.py*uy);pts.push([s+hor*proj,y,rr,Hl]);bedP.push([s,-(f.h-F.tideOff)]);ymin=Math.min(ymin,-(f.h-F.tideOff));ymax=Math.max(ymax,y)}
  const ex=SH.ex,padL=40,padR=14,top=52,bot=Hd-26;const yTop=Math.max(ymax,m.Hb*0.8)+1.0,yBot=Math.max(-Math.min(ymin,-2)*1.0,4);
  const xs=v=>padL+(v-s0)/(s1-s0)*(Wd-padL-padR);
  const vScale=(bot-top)/((yTop+yBot)*ex);const ys=v=>top+(yTop-v)*ex*vScale;
  // water body (even-odd fill leaves the tube open)
  x.beginPath();x.moveTo(xs(pts[0][0]),ys(pts[0][1]));for(const p of pts)x.lineTo(xs(p[0]),ys(p[1]));
  for(let q=bedP.length-1;q>=0;q--)x.lineTo(xs(bedP[q][0]),ys(Math.min(bedP[q][1]-0.3,pts[q][1])));x.closePath();
  const wg=x.createLinearGradient(0,top,0,bot);wg.addColorStop(0,'#3fb3b8');wg.addColorStop(0.5,'#17708a');wg.addColorStop(1,'#0b3f55');x.fillStyle=wg;x.fill('evenodd');
  // foam on broken water
  x.lineWidth=3;x.lineCap='round';for(let q=1;q<pts.length;q++){const r=pts[q][2];if(r<1.05||pts[q][3]<0.05)continue;x.strokeStyle=`rgba(255,255,255,${Math.min(0.95,(r-1)*2)})`;x.beginPath();x.moveTo(xs(pts[q-1][0]),ys(pts[q-1][1]));x.lineTo(xs(pts[q][0]),ys(pts[q][1]));x.stroke()}
  x.strokeStyle='rgba(255,255,255,.9)';x.lineWidth=1.5;x.beginPath();pts.forEach((p,q)=>q?x.lineTo(xs(p[0]),ys(p[1])):x.moveTo(xs(p[0]),ys(p[1])));x.stroke();
  // seafloor
  x.beginPath();x.moveTo(xs(bedP[0][0]),ys(bedP[0][1]));for(const p of bedP)x.lineTo(xs(p[0]),ys(p[1]));x.lineTo(xs(bedP[bedP.length-1][0]),Hd);x.lineTo(xs(bedP[0][0]),Hd);x.closePath();
  x.fillStyle=S.b.prof==='beach'||S.b.prof==='canyon'?'#c9b48a':'#7d725d';x.fill();x.strokeStyle='rgba(0,0,0,.25)';x.lineWidth=1;x.stroke();
  // still-water line
  x.setLineDash([4,4]);x.strokeStyle=mute;x.beginPath();x.moveTo(padL,ys(F.tideOff));x.lineTo(Wd-padR,ys(F.tideOff));x.stroke();x.setLineDash([]);
  // break marker: depth where H = 0.78 h at the peak
  const hb=m.Hb/0.78;let sb=null;for(let q=0;q<bedP.length;q++){if(-bedP[q][1]+F.tideOff<=hb){sb=bedP[q][0];break}}
  if(sb!=null){x.strokeStyle='#ff5b35';x.lineWidth=1.5;x.beginPath();x.moveTo(xs(sb),ys(-hb+F.tideOff));x.lineTo(xs(sb),top+4);x.stroke();
    x.fillStyle='#ff5b35';x.font='700 12px Archivo,sans-serif';x.textAlign=xs(sb)>Wd-180?'right':'left';x.fillText(`Breaks here, ${hb.toFixed(1)} m deep`,xs(sb)+(x.textAlign==='right'?-6:6),ys(-hb+F.tideOff)+14)}
  // surfer for scale, standing on the face just ahead of the curl
  let best=-1,bh=0;for(let q=0;q<pts.length;q++){if(pts[q][2]>0.85&&pts[q][2]<1.05&&pts[q][1]>bh){bh=pts[q][1];best=q}}
  if(best>8){const q=Math.max(0,best-6),px=xs(pts[q][0]),py=ys(pts[q][1]*0.55+F.tideOff*0.45),hp=1.75*ex*vScale;x.fillStyle=dk?'#e4eff2':'#10202a';
    x.fillRect(px-hp*0.36,py,hp*0.72,Math.max(2,hp*0.06));x.beginPath();x.arc(px,py-hp*0.84,hp*0.09,0,7);x.fill();x.fillRect(px-hp*0.06,py-hp*0.74,hp*0.12,hp*0.42);x.fillRect(px-hp*0.18,py-hp*0.34,hp*0.36,hp*0.34)}
  // wind arrow
  const W=S.wind;if(W&&W.kt>0.5){const dir=W.off>0?1:-1;const ax=padL+6,ay=Hd-50;x.strokeStyle=W.off>0.2?'#0b8a6a':W.off<-0.2?'#ff5b35':mute;x.lineWidth=2.5;x.beginPath();x.moveTo(ax+(dir>0?50:0),ay);x.lineTo(ax+(dir>0?0:50),ay);
    const hx=ax+(dir>0?0:50);x.moveTo(hx,ay);x.lineTo(hx+(dir>0?8:-8),ay-5);x.moveTo(hx,ay);x.lineTo(hx+(dir>0?8:-8),ay+5);x.stroke();
    x.fillStyle=ink;x.font='600 11px Archivo,sans-serif';x.textAlign='left';x.fillText(`${Math.round(W.kt)} kt ${W.off>0.2?'offshore':W.off<-0.2?'onshore':'cross'}`,ax,ay+18)}
  // axes and text
  x.fillStyle=ink;x.font='700 13px Archivo,sans-serif';x.textAlign='left';
  const kind=m.xi<0.4?'Spilling':m.xi<0.75?'Plunging':m.xi<2?'Barreling':'Surging';
  x.fillText(`${kind} · Iribarren ${m.xi.toFixed(2)} · set face ${(m.Hb*3.281).toFixed(1)} ft`,10,18);
  x.fillStyle=mute;x.font='600 11px Archivo,sans-serif';x.fillText(Wd<560?`Set waves through the peak · ${ex===1?'true scale':ex+'× taller'}`:`Set waves along their path through the peak · ${ex===1?'true scale':ex+'× taller'} · ← offshore, shore →`,10,34);
  x.textAlign='right';x.fillText(`${Math.round(s1-s0)} m`,Wd-padR,Hd-8);x.textAlign='left';x.fillText('5 m',4,ys(F.tideOff-5)+4);
  x.strokeStyle=mute;x.beginPath();x.moveTo(padL-6,ys(F.tideOff));x.lineTo(padL-6,ys(F.tideOff-5));x.stroke()}

window.BreakView={ok:()=>hasT()&&!!THREE.OrbitControls,build,frame,drawShape,setCam:k=>{if(S.F)setCam(k)},
  setSlow:v=>{S.slow=v},setExaggeration:v=>{SH.ex=v},loadExtra,get state(){return S}};
loadExtra('coned_rincon.json');
})();
