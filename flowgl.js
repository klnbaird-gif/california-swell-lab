/* FlowGL: GPU particle flow layer (wind / swell) for the Swell Lab maps.
 * Technique adapted from mapbox/webgl-wind (ISC License, Copyright (c) 2017 Mapbox):
 * particle positions live in a texture, a shader moves them through a velocity
 * texture, and trails come from fading the previous frame.
 * Works on WebGL1 (iPhone included) with plain 8-bit textures.
 *
 * const L = FlowGL.create();            // null if WebGL is unavailable
 * L.setView(W,H,dpr,viewKey,area)       // clears trails when viewKey changes; one particle per `area` px²
 * L.setField(nx,ny,fn,dataKey,maxV)     // fn(i,j) -> [vx,vy,alpha,mask], vx/vy in CSS px per frame (60 fps)
 * L.step(dt,color)                      // advance + render; then ctx.drawImage(L.canvas,0,0,W,H)
 */
(function(){
'use strict';
const QUAD=new Float32Array([0,0,1,0,0,1,0,1,1,0,1,1]);
const VS_QUAD=`precision mediump float;attribute vec2 a_pos;varying vec2 v_uv;void main(){v_uv=a_pos;gl_Position=vec4(2.0*a_pos-1.0,0,1);}`;
const FS_FADE=`precision mediump float;uniform sampler2D u_tex;uniform float u_fade;varying vec2 v_uv;void main(){gl_FragColor=texture2D(u_tex,v_uv)*u_fade;}`;
const FS_COPY=`precision mediump float;uniform sampler2D u_tex;varying vec2 v_uv;void main(){gl_FragColor=texture2D(u_tex,v_uv);}`;
const FS_UPDATE=`precision highp float;
uniform sampler2D u_state;uniform sampler2D u_field;uniform vec2 u_px;uniform float u_maxv;uniform float u_dt;uniform float u_seed;uniform float u_drop;
varying vec2 v_uv;
const vec3 R=vec3(12.9898,78.233,4375.85453);
float rand(vec2 co){float t=dot(R.xy,co);return fract(sin(t)*(R.z+t));}
void main(){
  vec4 c=texture2D(u_state,v_uv);
  vec2 pos=vec2(c.r/255.0+c.b,c.g/255.0+c.a);
  vec4 f=texture2D(u_field,pos);
  vec2 vel=(f.rg*2.0-1.0)*u_maxv;
  pos+=vel*u_px*u_dt;
  vec2 seed=(pos+v_uv)*u_seed;
  float drop=step(1.0-u_drop,rand(seed));
  if(f.b<0.5||pos.x<0.0||pos.x>1.0||pos.y<0.0||pos.y>1.0)drop=1.0;
  vec2 rp=vec2(rand(seed+1.3),rand(seed+2.1));
  pos=mix(pos,rp,drop);
  gl_FragColor=vec4(fract(pos*255.0),floor(pos*255.0)/255.0);
}`;
const VS_DRAW=`precision mediump float;attribute float a_index;uniform sampler2D u_state;uniform float u_res;uniform float u_size;varying vec2 v_pos;
void main(){vec4 c=texture2D(u_state,vec2(fract(a_index/u_res),floor(a_index/u_res)/u_res));
  v_pos=vec2(c.r/255.0+c.b,c.g/255.0+c.a);gl_PointSize=u_size;gl_Position=vec4(2.0*v_pos.x-1.0,1.0-2.0*v_pos.y,0,1);}`;
const FS_DRAW=`precision mediump float;uniform sampler2D u_field;uniform vec4 u_color;varying vec2 v_pos;
void main(){vec4 f=texture2D(u_field,v_pos);float a=u_color.a*f.a*step(0.5,f.b);gl_FragColor=vec4(u_color.rgb*a,a);}`;

function prog(gl,vs,fs){const p=gl.createProgram();for(const [t,s] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const sh=gl.createShader(t);gl.shaderSource(sh,s);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));gl.attachShader(p,sh)}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  const o={p};const n=gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);for(let i=0;i<n;i++){const a=gl.getActiveAttrib(p,i);o[a.name]=gl.getAttribLocation(p,a.name)}
  const m=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<m;i++){const u=gl.getActiveUniform(p,i);o[u.name]=gl.getUniformLocation(p,u.name)}return o}
function tex(gl,filter,w,h,data){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data);return t}

function create(){
  const canvas=document.createElement('canvas');
  let gl;try{gl=canvas.getContext('webgl',{premultipliedAlpha:true,alpha:true,antialias:false,preserveDrawingBuffer:true,depth:false,stencil:false})}catch(e){}
  if(!gl)return null;
  let P;try{P={fade:prog(gl,VS_QUAD,FS_FADE),copy:prog(gl,VS_QUAD,FS_COPY),upd:prog(gl,VS_QUAD,FS_UPDATE),draw:prog(gl,VS_DRAW,FS_DRAW)}}catch(e){console.warn('FlowGL',e);return null}
  const quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,QUAD,gl.STATIC_DRAW);
  const fb=gl.createFramebuffer();
  const S={W:0,H:0,dpr:1,vk:null,dk:null,res:0,n:0,st0:null,st1:null,sc0:null,sc1:null,field:null,maxv:1,idx:null,fresh:true,want:0};

  function particles(n){const res=Math.ceil(Math.sqrt(n));S.res=res;S.n=res*res;
    const d=new Uint8Array(S.n*4);for(let i=0;i<d.length;i++)d[i]=Math.floor(Math.random()*256);
    if(S.st0){gl.deleteTexture(S.st0);gl.deleteTexture(S.st1)}
    S.st0=tex(gl,gl.NEAREST,res,res,d);S.st1=tex(gl,gl.NEAREST,res,res,d);
    const ix=new Float32Array(S.n);for(let i=0;i<S.n;i++)ix[i]=i;
    if(!S.idx)S.idx=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,S.idx);gl.bufferData(gl.ARRAY_BUFFER,ix,gl.STATIC_DRAW)}
  function screens(){const w=canvas.width,h=canvas.height,e=new Uint8Array(w*h*4);
    if(S.sc0){gl.deleteTexture(S.sc0);gl.deleteTexture(S.sc1)}S.sc0=tex(gl,gl.NEAREST,w,h,e);S.sc1=tex(gl,gl.NEAREST,w,h,e)}
  function bindQuad(p){gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(p.a_pos);gl.vertexAttribPointer(p.a_pos,2,gl.FLOAT,false,0,0)}
  function target(t,w,h){gl.bindFramebuffer(gl.FRAMEBUFFER,t?fb:null);if(t)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);gl.viewport(0,0,w,h)}

  const L={canvas,gl,
    setView(W,H,dpr,key,area){dpr=Math.min(dpr||1,2);const w=Math.max(1,Math.round(W*dpr)),h=Math.max(1,Math.round(H*dpr));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;screens();S.fresh=true}
      const n=Math.min(16384,Math.max(1200,Math.round(W*H/(area||25))));if(Math.abs(n-S.want)>S.want*0.15||!S.n){S.want=n;particles(n)}
      S.W=W;S.H=H;S.dpr=dpr;if(key!==S.vk){S.vk=key;S.fresh=true}},
    setField(nx,ny,fn,key,maxv){if(key===S.dk)return;S.dk=key;S.maxv=maxv;
      const d=new Uint8Array(nx*ny*4);
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const r=fn(i,j),o=(j*nx+i)*4;
        if(!r||!r[3]){d[o]=d[o+1]=128;continue}
        d[o]=Math.round(Math.max(0,Math.min(1,r[0]/maxv*0.5+0.5))*255);d[o+1]=Math.round(Math.max(0,Math.min(1,r[1]/maxv*0.5+0.5))*255);
        d[o+2]=255;d[o+3]=Math.round(Math.max(0,Math.min(1,r[2]))*255)}
      if(S.field)gl.deleteTexture(S.field);S.field=tex(gl,gl.LINEAR,nx,ny,d)},
    clear(){S.fresh=true},
    step(dt,color){if(!S.field||!S.sc0)return;const w=canvas.width,h=canvas.height;dt=Math.max(0.2,Math.min(3,dt||1));
      gl.disable(gl.DEPTH_TEST);gl.disable(gl.STENCIL_TEST);
      if(S.fresh){for(const t of[S.sc0,S.sc1]){target(t,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)}S.fresh=false}
      // 1. fade previous trails into the other screen texture
      target(S.sc1,w,h);gl.disable(gl.BLEND);gl.useProgram(P.fade.p);bindQuad(P.fade);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,S.sc0);gl.uniform1i(P.fade.u_tex,0);gl.uniform1f(P.fade.u_fade,Math.pow(color.fade||0.94,dt));gl.drawArrays(gl.TRIANGLES,0,6);
      // 2. particles on top
      gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.useProgram(P.draw.p);
      gl.bindBuffer(gl.ARRAY_BUFFER,S.idx);gl.enableVertexAttribArray(P.draw.a_index);gl.vertexAttribPointer(P.draw.a_index,1,gl.FLOAT,false,0,0);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,S.st0);gl.uniform1i(P.draw.u_state,0);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,S.field);gl.uniform1i(P.draw.u_field,1);
      gl.uniform1f(P.draw.u_res,S.res);gl.uniform1f(P.draw.u_size,(color.size||1.4)*S.dpr);gl.uniform4f(P.draw.u_color,color.r,color.g,color.b,color.a);
      gl.drawArrays(gl.POINTS,0,S.n);gl.disableVertexAttribArray(P.draw.a_index);
      // 3. copy to the visible canvas
      target(null,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.disable(gl.BLEND);gl.useProgram(P.copy.p);bindQuad(P.copy);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,S.sc1);gl.uniform1i(P.copy.u_tex,0);gl.drawArrays(gl.TRIANGLES,0,6);
      // 4. move particles
      target(S.st1,S.res,S.res);gl.useProgram(P.upd.p);bindQuad(P.upd);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,S.st0);gl.uniform1i(P.upd.u_state,0);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,S.field);gl.uniform1i(P.upd.u_field,1);
      gl.uniform2f(P.upd.u_px,1/S.W,1/S.H);gl.uniform1f(P.upd.u_maxv,S.maxv);gl.uniform1f(P.upd.u_dt,dt);gl.uniform1f(P.upd.u_seed,Math.random()+0.5);gl.uniform1f(P.upd.u_drop,(color.drop||0.004)*dt);
      gl.drawArrays(gl.TRIANGLES,0,6);
      let t=S.st0;S.st0=S.st1;S.st1=t;t=S.sc0;S.sc0=S.sc1;S.sc1=t;
      target(null,w,h)},
    get count(){return S.n}};
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();L.lost=true});
  return L}
window.FlowGL={create};
})();
