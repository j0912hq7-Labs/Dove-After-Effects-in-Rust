// One chocolate bar, 121 pieces, one silk ribbon. WebGL2, no library. Every scene of the page is a state of the same bar.
(() => {
'use strict';
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
`;
// The ribbon is one function of y, shared by the mesh, by the reveal on the pieces and by the shadow pass.
const RIB = `
uniform vec4 uRib;   // sweep x, slant, sway, time
uniform vec4 uPull;  // pointer x, y, strength, reach
uniform vec3 uRib2;  // half length, width, height above the bar
float ribX(float y){ float t=uRib.w;
  float x=uRib.x+uRib.y*y+uRib.z*(sin(y*.40+t*.33)*1.3+sin(y*.93-t*.47)*.30);
  float d=y-uPull.y; return x+(uPull.x-x)*uPull.z*exp(-d*d/uPull.w); }
vec3 ribC(float y){ float t=uRib.w; return vec3(ribX(y),y,uRib2.z+.42*sin(y*.52+t*.38)+.20*sin(y*1.21-t*.55)); }
vec3 ribP(float u,float v){ float y=mix(-uRib2.x,uRib2.x,u),t=uRib.w,e=.06; vec3 c=ribC(y),T=normalize(ribC(y+e)-ribC(y-e));
  vec3 W=normalize(cross(T,vec3(0,0,1))),N=cross(W,T); float f=.66*sin(y*.33-t*.27+.6)+.40*sin(y*.71+t*.21+1.9),k=v-.5,wd=uRib2.y*(1.+.16*sin(y*.61+t*.31+.8)+.09*sin(y*1.43-t*.44));
  vec3 S=cos(f)*W+sin(f)*N,M=cos(f)*N-sin(f)*W;
  float g=k+.10*sin(y*.83+t*.37), pl=(.115+.055*sin(y*.9-t*.3))*sin(g*11.+y*.62+t*.42)+.050*sin(g*23.-y*1.05+t*.55)+.10*k*sin(y*2.1+k*3.-t*.7)*smoothstep(.18,.5,abs(k));
  return c+S*k*wd+M*((k*k-.08)*.50*sin(y*.45+t*.3)+pl)+vec3(0,0,abs(sin(f))*uRib2.y*.42); }
`;
const LIGHT = `
uniform vec3 uEye; uniform vec3 uKey; uniform float uWarm;
float box(vec2 p,vec2 c,vec2 h,float b){ vec2 q=smoothstep(h+b,h-b,abs(p-c)); return q.x*q.y; }
// A chocolate studio: one large softbox over the back edge, a long strip on the left, a low amber kicker on the right.
vec3 env(vec3 d,float r){ float b=.05+r*1.15; vec3 c=mix(vec3(.010,.0055,.003),vec3(.085,.052,.032),smoothstep(-.35,1.,d.z));
  if(d.z>.02){ vec2 p=d.xy/(d.z+.16); float g=1./(1.+r*2.2);
    c+=vec3(1.,.90,.76)*6.2*g*box(p,vec2(-.15,1.18),vec2(1.25,.30),b);
    c+=vec3(1.,.83,.60)*4.2*g*box(p,vec2(-1.95,-.1),vec2(.16,1.5),b);
    c+=vec3(.72,.80,1.)*1.1*g*box(p,vec2(1.9,.55),vec2(.10,.8),b); }
  c+=vec3(1.,.56,.24)*1.5*exp(-dot(d-normalize(vec3(.86,-.22,.22)),d-normalize(vec3(.86,-.22,.22)))/(.07+r*.6));
  return c*uWarm; }
vec3 hemi(vec3 n){ return mix(vec3(.10,.055,.030),vec3(.52,.40,.30),n.z*.5+.5)*uWarm; }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return noise(p)*.55+noise(p*2.1+7.)*.29+noise(p*4.3+3.)*.16; }
`;
const SHADOW = `
uniform sampler2DShadow uShadow; uniform mat4 uLVP;
float shade(vec3 P,vec3 N){ vec4 q=uLVP*vec4(P+N*.045,1); vec3 s=q.xyz/q.w*.5+.5; if(s.z>1.||any(lessThan(s.xy,vec2(0)))||any(greaterThan(s.xy,vec2(1)))) return 1.;
  float a=0.,k=1.35/float(textureSize(uShadow,0).x); for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++) a+=texture(uShadow,vec3(s.xy+vec2(x,y)*k*1.25,s.z-.0012)); return a/25.; }
`;
const PIECE_IO = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 iA; layout(location=3) in vec4 iB; layout(location=4) in vec2 iC;
uniform mat4 uModel; uniform float uSolo;
// iA: x, y, lift, turn   iB: reveal, leak, gold, dim   iC: picture cell, scale
void place(out vec3 P,out vec3 N){ vec3 p=aP*iC.y,n=aN; float a=iA.w,c=cos(a),s=sin(a); p.yz=mat2(c,s,-s,c)*(p.yz-vec2(0,.15))+vec2(0,.15); n.yz=mat2(c,s,-s,c)*n.yz;
  P=p+vec3(iA.xy,iA.z); N=n; if(uSolo>.5){ P=(uModel*vec4(aP,1)).xyz; N=mat3(uModel)*aN; } }
`;
const VS_PIECE = HEAD + PIECE_IO + `uniform mat4 uVP; out vec3 vP,vN,vL; out vec4 vB; flat out float vI;
void main(){ vec3 P,N; place(P,N); vP=P; vN=N; vL=aP; vB=iB; vI=iC.x; gl_Position=uVP*vec4(P,1); }`;
const VS_PIECE_S = HEAD + PIECE_IO + `uniform mat4 uVP; void main(){ vec3 P,N; place(P,N); gl_Position=uVP*vec4(P,1); }`;
const FS_NONE = HEAD + `void main(){}`;
const FS_PIECE = HEAD + RIB + LIGHT + SHADOW + `
in vec3 vP,vN,vL; in vec4 vB; flat in float vI; out vec4 o;
uniform sampler2D uWall,uMark,uAtlas; uniform vec2 uHalf; uniform float uSweep,uSolo,uFrame,uTime,uPic; uniform vec3 uHot;
float rr(vec2 p,vec2 h,float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vP); vec2 top=uHalf-.105; float flatTop=smoothstep(.292,.2995,vL.z);
  vec2 uv=vL.xy/top*.5+.5; float n=fbm(vP.xy*2.3+vI*3.1);
  float d=rr(vL.xy,top,.055),pic=smoothstep(.006,-.006,d)*flatTop*uPic;
  // what is uncovered: this piece on its own, or everything the ribbon has already passed over
  float sweep=smoothstep(-.30,.55,vP.x-ribX(vP.y)+(n-.5)*.7)*uSweep, r=max(vB.x,sweep*(1.-uSolo));
  float edge=smoothstep(.0,.16,r*1.2-n*.2-.02)*(1.-smoothstep(.72,1.,r)), see=smoothstep(n*.55,n*.55+.4,r*1.02); see=mix(see,1.,step(.999,r));
  // embossed script on a bare piece
  vec2 mu=vec2(uv.x,1.-uv.y); float e=.006; float h0=texture(uMark,mu).r,hx=texture(uMark,mu+vec2(e,0)).r,hy=texture(uMark,mu+vec2(0,e*1.78)).r;
  N=normalize(N+vec3((h0-hx),-(h0-hy),0)*1.5*flatTop*(1.-see)+vec3(fbm(vP.xy*9.)-.5,fbm(vP.yx*9.+4.)-.5,0)*.03+vec3((uv-.5)*vec2(.34,.50)*flatTop,0)*(1.-see));
  float sh=shade(vP,normalize(vN)),ao=mix(.30,1.,smoothstep(-.02,.26,vL.z)); float nl=dot(N,uKey);
  vec3 alb=mix(vec3(.034,.0118,.0056),vec3(.056,.0205,.0098),n*.7+h0*.35*flatTop);
  vec3 dif=alb*(vec3(1.,.90,.78)*2.9*clamp((nl+.32)/1.32,0.,1.)*mix(.16,1.,sh)+hemi(N)*ao*1.25)*uWarm;
  float rough=mix(.23,.36,n),nv=clamp(dot(N,V),0.,1.),F=.045+.955*pow(1.-nv,5.)*.55; vec3 R=reflect(-V,N);
  vec3 c=dif*.86+env(R,rough)*vec3(1.,.80,.60)*F*mix(.35,1.,sh)*ao*2.0; 
  // the picture sits under a thin glaze
  vec2 cell=vec2(mod(vI,11.),floor(vI/11.)),p=clamp(uv,.012,.988); p.y=1.-p.y; vec3 im=texture(uWall,(cell+p)/11.).rgb;
  if(uSolo>.5){ float f=floor(uFrame),g=min(f+1.,11.); vec2 a=vec2(mod(f,6.),floor(f/6.)),b=vec2(mod(g,6.),floor(g/6.)); im=mix(texture(uAtlas,(a+p)/vec2(6,2)).rgb,texture(uAtlas,(b+p)/vec2(6,2)).rgb,smoothstep(.35,.65,fract(uFrame))); }
  im=pow(im,vec3(2.2)); if(uSolo<.5) im*=vec3(.94,.82,.68); float chk=mod(floor(uv.x*16.)+floor(uv.y*9.),2.); vec3 ck=mix(vec3(.13,.15,.18),vec3(.50,.56,.62),chk);
  float hole=smoothstep(.62-vB.y*.55,.70-vB.y*.55,noise(uv*vec2(7.,4.)+vI)+.12*noise(uv*22.))*step(.001,vB.y); im=mix(im,ck,hole*min(1.,vB.y*1.6));
  vec3 lit=im*(uSolo>.5?1.02:mix(.40,1.04,sh)*mix(.93,1.05,clamp(nl,0.,1.)))+env(reflect(-V,normalize(vN+vec3(N.xy-vN.xy,0)*.3)),.10)*(.018+.16*pow(1.-nv,5.))*mix(.3,1.,sh);
  c=mix(c,lit,see*pic);
  float rim=smoothstep(.022,.0,abs(d+.004))*flatTop; vec3 gold=vec3(1.,.70,.36);
  c+=gold*(edge*(1.-see*.4)*flatTop*.34*(1.-uSolo)); 
  c=mix(c,gold*(.25+env(R,.2)*.5+1.2*clamp(nl,0.,1.)),clamp(vB.z,0.,1.)*(rim+.85*(1.-flatTop)*smoothstep(.10,.29,vL.z)));
  float hot=exp(-dot(vP.xy-uHot.xy,vP.xy-uHot.xy)*.5)*uHot.z; c+=(c*.7+alb*.7)*hot;
  c*=1.-vB.w*.80; o=vec4(c,distance(uEye,vP)); }`;
const FS_GROUND = HEAD + LIGHT + SHADOW + `in vec3 vP; out vec4 o; uniform vec3 uBack; uniform vec2 uExt;
void main(){ vec3 V=normalize(uEye-vP); float sh=shade(vP,vec3(0,0,1)); vec2 q=max(abs(vP.xy)-uExt,0.); float near=exp(-length(q)*.42);
  float r=length(vP.xy/uExt); vec3 c=uBack*mix(1.,mix(.22,1.7,sh),exp(-r*r*.16))+uBack*.9*exp(-r*r*.30)*sh; c*=1.-.55*near*(1.-sh);
  c+=env(reflect(-V,normalize(vec3((noise(vP.xy*3.)-.5)*.05,(noise(vP.yx*3.+9.)-.5)*.05,1))),.5)*.016*exp(-r*r*.12)*sh; o=vec4(c,distance(uEye,vP)); }`;
const VS_GROUND = HEAD + `layout(location=0) in vec3 aP; uniform mat4 uVP; out vec3 vP; void main(){ vP=aP; gl_Position=uVP*vec4(aP,1); }`;
const VS_RIB = HEAD + RIB + `layout(location=0) in vec2 aU; uniform mat4 uVP; out vec3 vP,vN,vT; out vec2 vU;
void main(){ vec3 p=ribP(aU.x,aU.y),a=ribP(aU.x+.002,aU.y)-ribP(aU.x-.002,aU.y),b=ribP(aU.x,aU.y+.02)-ribP(aU.x,aU.y-.02); vP=p; vT=normalize(a); vN=normalize(cross(b,a)); vU=aU; gl_Position=uVP*vec4(p,1); }`;
const VS_RIB_S = HEAD + RIB + `layout(location=0) in vec2 aU; uniform mat4 uVP; void main(){ gl_Position=uVP*vec4(ribP(aU.x,aU.y),1); }`;
const FS_RIB = HEAD + LIGHT + SHADOW + `in vec3 vP,vN,vT; in vec2 vU; out vec4 o;
void main(){ vec3 V=normalize(uEye-vP),N=normalize(vN),T=normalize(vT); float back=step(dot(N,V),0.); if(back>.5) N=-N; vec3 B=cross(N,T);
  float th=noise(vec2(vU.y*210.,vU.x*9.))-.5, sl=noise(vec2(vU.y*26.,vU.x*5.))-.5; N=normalize(N+B*(th*.10+sl*.08));
  vec3 alb=mix(vec3(.635,.446,.215),vec3(.40,.235,.085),back); float sh=mix(.42,1.,shade(vP,N)),nl=dot(N,uKey);
  vec3 s=vec3(0); for(int i=-2;i<=2;i++){ vec3 M=normalize(N+T*float(i)*.15); s+=env(reflect(-V,M),.24); } s/=5.;
  float nv=clamp(dot(N,V),0.,1.),hem=smoothstep(.0,.028,vU.y)*smoothstep(1.,.972,vU.y);
  float lam=clamp((nl+.25)/1.25,0.,1.); vec3 c=alb*(vec3(1.,.93,.83)*1.02*lam*lam*sh+hemi(N)*.50)*uWarm+s*mix(vec3(1.,.86,.62),alb,.30)*(.34+.7*pow(1.-nv,4.))*sh;
  c+=alb*vec3(1.,.72,.42)*.20*pow(1.-nv,2.5); c*=mix(.62,1.,hem); o=vec4(c,distance(uEye,vP)); }`;
const VS_Q = HEAD + `out vec2 u; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); u=p; gl_Position=vec4(p*2.-1.,0,1); }`;
const FS_DOWN = HEAD + `in vec2 u; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFocus,uAper;
void main(){ vec4 s=vec4(0); float w=0.; for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec4 c=texture(uT,u+(vec2(x,y)*2.-1.)*uPx); s+=vec4(min(c.rgb,vec3(8.)),c.a); w+=1.; } o=s/w; }`;
const FS_BLUR = HEAD + `in vec2 u; out vec4 o; uniform sampler2D uT; uniform vec2 uPx;
void main(){ vec4 s=texture(uT,u)*.2042; s+=(texture(uT,u+uPx*1.407)+texture(uT,u-uPx*1.407))*.3040; s+=(texture(uT,u+uPx*3.294)+texture(uT,u-uPx*3.294))*.0939; o=s; }`;
const FS_OUT = HEAD + `in vec2 u; out vec4 o; uniform sampler2D uT,uB,uB2; uniform float uFocus,uAper,uTime,uDark; uniform vec2 uRes;
vec3 curve(vec3 x){ vec3 a=min(x,.62),b=max(x-.62,0.); return a+.38*(1.-exp(-b/.38)); }
void main(){ vec4 s=texture(uT,u),b=texture(uB,u),w=texture(uB2,u); float z=s.a,coc=clamp(abs(z-uFocus)/uFocus*uAper-.10,0.,1.);
  vec3 c=mix(s.rgb,b.rgb,smoothstep(0.,.55,coc)); c=mix(c,w.rgb,smoothstep(.45,1.,coc)); c+=max(w.rgb-.55,0.)*.16; c*=uDark;
  vec2 q=u-.5; c*=1.-dot(q,q)*.42; c=curve(c); c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
  float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5; o=vec4(c+g*.013,1); }`;

// ---------- small maths ----------
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], norm=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l]};
const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;}return o;};
const view=(e,x,y,z)=>new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]);
const persp=(f,a,n,g,sx,sy)=>{const t=1/Math.tan(f/2);return new Float32Array([t/a,0,0,0,0,t,0,0,-sx,-sy,(g+n)/(n-g),-1,0,0,2*g*n/(n-g),0]);};
const ortho=(w,h,n,f)=>new Float32Array([1/w,0,0,0,0,1/h,0,0,0,0,-2/(f-n),0,0,0,-(f+n)/(f-n),1]);
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t, smooth=t=>{t=clamp(t);return t*t*(3-2*t)};

// A piece: rings of a rounded rectangle climbing a rounded bevel, closed by a flat top at z=.30
function mesh(hx,hy,rad,seg,prof){ const ring=[]; for(let q=0;q<4;q++) for(let i=0;i<=seg;i++){ const a=(q+i/seg)*Math.PI/2; ring.push([Math.cos(a),Math.sin(a),q]); }
  const n=ring.length,V=[],I=[],sg=[[1,1],[-1,1],[-1,-1],[1,-1]];
  const nr=prof.map((p,k)=>{ const a=prof[Math.max(0,k-1)],b=prof[Math.min(prof.length-1,k+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1; return [dz/l,dx/l]; });
  prof.forEach(([ins,z],k)=>{ const r=Math.max(.004,rad-ins); for(const [c,s,q] of ring){ V.push(sg[q][0]*(hx-ins-r)+c*r,sg[q][1]*(hy-ins-r)+s*r,z,c*nr[k][0],s*nr[k][0],nr[k][1]); } });
  for(let k=0;k<prof.length-1;k++) for(let i=0;i<n;i++){ const a=k*n+i,b=k*n+(i+1)%n,c=a+n,d=b+n; I.push(a,b,d,a,d,c); }
  const last=(prof.length-1)*n,m=V.length/6; for(let i=0;i<n;i++) V.push(V[(last+i)*6],V[(last+i)*6+1],V[(last+i)*6+2],0,0,1); V.push(0,0,prof.at(-1)[1],0,0,1); for(let i=0;i<n;i++) I.push(m+i,m+(i+1)%n,m+n);
  return {v:new Float32Array(V),i:new Uint16Array(I)}; }

function create(canvas,o){
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:!!o.keep}); if(!gl) return null;
  const hdr=!!gl.getExtension('EXT_color_buffer_float')||!!gl.getExtension('EXT_color_buffer_half_float'); if(!hdr) return null;
  const prog=(v,f)=>{ const p=gl.createProgram(); for(const [t,s] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){ const h=gl.createShader(t); gl.shaderSource(h,s); gl.compileShader(h); gl.attachShader(p,h); if(o.debug&&!gl.getShaderParameter(h,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); } gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)||'link'); const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS); for(let i=0;i<n;i++){ const a=gl.getActiveUniform(p,i); u[a.name]=gl.getUniformLocation(p,a.name); } return {p,u}; };
  let P; try{ P={piece:prog(VS_PIECE,FS_PIECE),pieceS:prog(VS_PIECE_S,FS_NONE),ground:prog(VS_GROUND,FS_GROUND),rib:prog(VS_RIB,FS_RIB),ribS:prog(VS_RIB_S,FS_NONE),down:prog(VS_Q,FS_DOWN),blur:prog(VS_Q,FS_BLUR),out:prog(VS_Q,FS_OUT)}; }catch(e){ if(o.debug) console.error(String(e)); return null; }
  const small=o.small, HX=.8,HY=.45,GAP=.018, seg=small?4:7;
  const prof=[[0,-.02],[0,.085],[.006,.112],[.022,.134],[.052,.236],[.060,.262],[.071,.281],[.086,.294],[.105,.30]];
  const pm=mesh(HX-GAP,HY-GAP,.085,seg,prof);
  const buf=(t,d,u=gl.STATIC_DRAW)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,u);return b;};
  const inst=new Float32Array(122*10),ib=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,ib); gl.bufferData(gl.ARRAY_BUFFER,inst.byteLength,gl.DYNAMIC_DRAW);
  const vao=(b,e,ins)=>{ const v=gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e); if(ins){ gl.bindBuffer(gl.ARRAY_BUFFER,ib); [[2,4,0],[3,4,16],[4,2,32]].forEach(([l,s,f])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,s,gl.FLOAT,false,40,f);gl.vertexAttribDivisor(l,1);}); } gl.bindVertexArray(null); return v; };
  const pv=vao(buf(gl.ARRAY_BUFFER,pm.v),buf(gl.ELEMENT_ARRAY_BUFFER,pm.i),true);
  // ribbon grid
  const RU=small?150:300,RV=small?18:32,rv=[],ri=[]; for(let i=0;i<=RU;i++) for(let j=0;j<=RV;j++) rv.push(i/RU,j/RV); for(let i=0;i<RU;i++) for(let j=0;j<RV;j++){ const a=i*(RV+1)+j,b=a+RV+1; ri.push(a,b,b+1,a,b+1,a+1); }
  const rva=gl.createVertexArray(); gl.bindVertexArray(rva); buf(gl.ARRAY_BUFFER,new Float32Array(rv)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,8,0); buf(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ri)); gl.bindVertexArray(null);
  const G=70,gva=gl.createVertexArray(); gl.bindVertexArray(gva); buf(gl.ARRAY_BUFFER,new Float32Array([-G,-G,-.13,G,-G,-.13,-G,G,-.13,G,G,-.13])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0); gl.bindVertexArray(null);
  const eva=gl.createVertexArray();
  // the slab that joins the pieces
  let slab=null,ext=[1,1]; const lay={cols:0,rows:0};
  const layout=cols=>{ if(lay.cols===cols) return; lay.cols=cols; lay.rows=Math.ceil(121/cols); const w=cols*HX,h=lay.rows*HY; ext=[w+.1,h+.1];
    const m=mesh(w+.10,h+.10,.17,8,[[0,-.13],[0,-.03],[.014,.0],[.045,.022],[.075,.026]]); if(slab) gl.deleteVertexArray(slab.v); slab={v:vao(buf(gl.ARRAY_BUFFER,m.v),buf(gl.ELEMENT_ARRAY_BUFFER,m.i),true),n:m.i.length};
    for(let i=0;i<121;i++){ home[i]=[(i%cols-(cols-1)/2)*HX*2,((lay.rows-1)/2-Math.floor(i/cols))*HY*2]; } };
  const home=Array.from({length:121},()=>[0,0]);
  // textures
  const tex=(src,srgb,mip)=>{ const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(src)); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE); return t; };
  const T={wall:tex([60,30,16,255]),mark:tex([0,0,0,255]),atlas:tex([60,30,16,255])}; const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
  const put=(t,src,mip)=>{ gl.bindTexture(gl.TEXTURE_2D,t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src); if(mip){ gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR); if(aniso) gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,8); } };
  const image=(url,fn,bad)=>{ const i=new Image(); i.onload=()=>{ if(!gl.isContextLost()) fn(i); wake(); o.ready&&o.ready(); }; i.onerror=()=>bad&&bad(); i.src=url; };
  let picReady=0; image(o.poster,i=>{ if(!video.live) put(T.wall,i,true); picReady=1; });
  image(o.mark,i=>{ const c=document.createElement('canvas'); c.width=512; c.height=288; const x=c.getContext('2d'); x.fillStyle='#000'; x.fillRect(0,0,512,288); const w=330,h=w*i.naturalHeight/i.naturalWidth; x.filter='blur(5px)'; for(let k=0;k<2;k++) x.drawImage(i,(512-w)/2,(288-h)/2,w,h); x.filter='blur(1.4px)'; x.globalAlpha=.55; x.drawImage(i,(512-w)/2,(288-h)/2,w,h); put(T.mark,c,true); });
  const video={el:null,live:false,fresh:false,want:false};
  const startVideo=()=>{ if(video.el||!o.video) return; const v=document.createElement('video'); Object.assign(v,{muted:true,loop:true,playsInline:true,preload:'auto',src:o.video}); v.setAttribute('muted',''); v.setAttribute('playsinline',''); v.setAttribute('aria-hidden','true'); v.tabIndex=-1; v.style.cssText='position:absolute;width:2px;height:2px;left:0;top:0;opacity:.01;pointer-events:none'; canvas.parentNode.append(v); video.el=v; const cb=()=>{ video.fresh=true; if(v.requestVideoFrameCallback) v.requestVideoFrameCallback(cb); }; if(v.requestVideoFrameCallback) v.requestVideoFrameCallback(cb); else v.addEventListener('timeupdate',cb); if(video.want) v.play().catch(()=>{}); };
  const playVideo=on=>{ video.want=on; if(on) startVideo(); if(video.el){ if(on) video.el.play().catch(()=>{}); else video.el.pause(); } };
  // targets
  const SM=small?1024:2048; const st=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,st); gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SM,SM); [[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]].forEach(([a,b])=>gl.texParameteri(gl.TEXTURE_2D,a,b));
  const sf=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,sf); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,st,0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  let W=0,H=0,R=null; const freeR=()=>{ if(!R) return; [R.ms,R.a,R.q1,R.q2,R.e1,R.e2].forEach(x=>x&&gl.deleteFramebuffer(x.f)); [R.a,R.q1,R.q2,R.e1,R.e2].forEach(x=>gl.deleteTexture(x.t)); gl.deleteRenderbuffer(R.c); gl.deleteRenderbuffer(R.d); };
  const target=(w,h)=>{ const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t); gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,w,h); [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]].forEach(([a,b])=>gl.texParameteri(gl.TEXTURE_2D,a,b)); const f=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,f); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0); return {t,f,w,h}; };
  gl.getExtension('OES_texture_float_linear'); gl.getExtension('OES_texture_half_float_linear');
  const fail=()=>{ if(S.lost) return; S.lost=true; o.lost&&o.lost(); };
  let MS=-1; const samples=()=>{ if(MS<0){ const a=[...(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)||[])],b=[...(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES)||[])]; MS=Math.max(0,...a.filter(n=>n<=4&&b.includes(n))); } return MS; };
  const size=()=>{ const cap=small?1.7e6:3.3e6,area=Math.max(1,canvas.clientWidth*canvas.clientHeight),d=Math.min(devicePixelRatio||1,o.dpr||2,Math.sqrt(cap/area))*S.q,w=Math.max(2,Math.round(canvas.clientWidth*d)),h=Math.max(2,Math.round(canvas.clientHeight*d)); if(w===W&&h===H) return; W=w;H=h; canvas.width=w; canvas.height=h; freeR();
    const ms=gl.createFramebuffer(),c=gl.createRenderbuffer(),dp=gl.createRenderbuffer(),n=samples(); gl.bindFramebuffer(gl.FRAMEBUFFER,ms); gl.bindRenderbuffer(gl.RENDERBUFFER,c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER,n,gl.RGBA16F,w,h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,c); gl.bindRenderbuffer(gl.RENDERBUFFER,dp); gl.renderbufferStorageMultisample(gl.RENDERBUFFER,n,gl.DEPTH_COMPONENT24,w,h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,dp); const whole=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    const w4=Math.max(1,w>>2),h4=Math.max(1,h>>2),w8=Math.max(1,w>>3),h8=Math.max(1,h>>3); R={ms:{f:ms},c,d:dp,a:target(w,h),q1:target(w4,h4),q2:target(w4,h4),e1:target(w8,h8),e2:target(w8,h8)}; if(!whole||gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) fail(); };

  // ---------- state ----------
  const S={q:1,frames:0,time:0,scene:null,on:false,lost:false};
  const cam={az:0,el:1,dist:20,tx:0,ty:0,tz:0,fov:.5,sx:0,sy:0,roll:0,ap:0,fd:0}, want={...cam}, vel={};
  const piece=Array.from({length:121},()=>({l:0,lv:0,t:0,tv:0,r:0,k:0,g:0,d:0,s:1, tl:0,tt:0,tr:0,tk:0,tg:0,td:0,ts:1,delay:0}));
  const rib={x:-14,xv:0,want:-14,slant:.34,sway:1,on:1,h:.95,w:1.5}, pull={x:0,y:0,s:0,ws:0}, hot={x:0,y:0,s:0,ws:0}, solo={i:-1,e:0,want:0,frame:0,yaw:0,pitch:0}, look={sweep:1,warm:1,dark:1,pic:1};
  let eye=[0,0,20],bx=[1,0,0],by=[0,1,0],bz=[0,0,1],VP=null,fcur=.5; const mouse={x:0,y:0,in:false};
  const camera=()=>{ const c=cam,ce=Math.cos(c.el),se=Math.sin(c.el),sa=Math.sin(c.az),ca=Math.cos(c.az); bz=[ce*sa,-ce*ca,se]; let up=[-se*sa,se*ca,ce]; bx=cross(up,bz); if(c.roll){ const k=Math.cos(c.roll),s=Math.sin(c.roll),x=bx,u=up; bx=[0,1,2].map(i=>x[i]*k+u[i]*s); up=[0,1,2].map(i=>u[i]*k-x[i]*s); } by=up; eye=[c.tx+bz[0]*c.dist,c.ty+bz[1]*c.dist,c.tz+bz[2]*c.dist]; fcur=c.fov; VP=mul(persp(c.fov,W/H,.3,160,c.sx,c.sy),view(eye,bx,by,bz)); };
  const ray=(nx,ny)=>{ const t=Math.tan(fcur/2),x=(nx-cam.sx)*t*W/H,y=(ny-cam.sy)*t; return norm([0,1,2].map(i=>bx[i]*x+by[i]*y-bz[i])); };
  const ground=(nx,ny,z=.3)=>{ const d=ray(nx,ny); if(d[2]>-.02) return null; const k=(z-eye[2])/d[2]; return [eye[0]+d[0]*k,eye[1]+d[1]*k]; };
  const pick=(nx,ny)=>{ const g=ground(nx,ny); if(!g) return -1; const c=Math.floor(g[0]/(HX*2)+lay.cols/2),r=Math.floor(lay.rows/2-g[1]/(HY*2)); if(c<0||r<0||c>=lay.cols||r>=lay.rows) return -1; const i=r*lay.cols+c; return i<121?i:-1; };
  const project=(p)=>{ const q=[0,1,2,3].map(r=>VP[r]*p[0]+VP[4+r]*p[1]+VP[8+r]*p[2]+VP[12+r]); return [q[0]/q[3],q[1]/q[3]]; };
  const spring=(o,k,v,t,w,dt)=>{ const a=w*w*(t-o[k])-2*w*o[v]; o[v]+=a*dt; o[k]+=o[v]*dt; };
  const KEY=norm([-.42,.50,1.05]);
  const step=dt=>{ const n=Math.max(1,Math.ceil(dt/.008)),h=dt/n;
    for(let q=0;q<n;q++){ for(const k in want){ const vk=vel[k]||(vel[k]={v:0}); const w=S.camW||6.5; const a=w*w*(want[k]-cam[k])-2*w*vk.v; vk.v+=a*h; cam[k]+=vk.v*h; }
      const a=S.ribW||9; rib.xv+=(a*a*(rib.want-rib.x)-2*a*rib.xv)*h; rib.x+=rib.xv*h;
      for(const p of piece){ if(p.delay>0){ p.delay-=h; continue; } p.lv+=(260*(p.tl-p.l)-22*p.lv)*h; p.l+=p.lv*h; p.tv+=(180*(p.tt-p.t)-17*p.tv)*h; p.t+=p.tv*h; const f=1-Math.exp(-h*8); p.r+=(p.tr-p.r)*f; p.k+=(p.tk-p.k)*f; p.g+=(p.tg-p.g)*(1-Math.exp(-h*14)); p.d+=(p.td-p.d)*f; p.s+=(p.ts-p.s)*f; }
      const f=1-Math.exp(-h*7); pull.s+=(pull.ws-pull.s)*f; hot.s+=(hot.ws-hot.s)*f; solo.e+=(solo.want-solo.e)*(1-Math.exp(-h*(solo.want?7.5:10))); } };
  const settle=()=>{ for(const k in want){ cam[k]=want[k]; if(vel[k]) vel[k].v=0; } rib.x=rib.want; rib.xv=0; for(const p of piece){ p.l=p.tl;p.lv=0;p.t=p.tt;p.tv=0;p.r=p.tr;p.k=p.tk;p.g=p.tg;p.d=p.td;p.s=p.ts;p.delay=0; } pull.s=pull.ws; hot.s=hot.ws; solo.e=solo.want; };
  const soloM=()=>{ const i=solo.i,hm=home[i]; const e=smooth(solo.e),f=solo.at||[0,0,.4]; const px=W/H,t=Math.tan(fcur/2),dist=(HX*2)/(2*t*px*f[2]), c=[0,1,2].map(k=>eye[k]-bz[k]*dist+bx[k]*(f[0]-cam.sx)*t*px*dist+by[k]*(f[1]-cam.sy)*t*dist);
    const sy=Math.sin(solo.yaw),cy=Math.cos(solo.yaw),sp=Math.sin(solo.pitch),cp=Math.cos(solo.pitch); let nz=norm([0,1,2].map(k=>bz[k]*cy*cp+bx[k]*sy*cp+by[k]*sp)),nx=norm(cross(by,nz)); const arc=Math.sin(e*Math.PI);
    const z=norm([0,1,2].map(k=>mix([0,0,1][k],nz[k],e))),x0=[0,1,2].map(k=>mix([1,0,0][k],nx[k],e)),y=norm(cross(z,x0)),x=cross(y,z),p=[mix(hm[0],c[0],e),mix(hm[1],c[1],e),mix(piece[i].l,c[2],e)+arc*.8]; return new Float32Array([...x,0,...y,0,...z,0,...p,1]); };
  const setU=(p,name,...v)=>{ const l=p.u[name]; if(l==null) return; if(v.length===1&&v[0].length===16) gl.uniformMatrix4fv(l,false,v[0]); else [0,gl.uniform1f,gl.uniform2f,gl.uniform3f,gl.uniform4f][v.length].call(gl,l,...v); };
  const samp=(p,name,unit,t)=>{ const l=p.u[name]; if(l==null) return; gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(gl.TEXTURE_2D,t); gl.uniform1i(l,unit); };
  const IDENT=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  const draw=()=>{ size(); if(S.lost||!lay.cols) return; camera(); const t=S.time;
    if(video.el&&video.fresh&&video.el.readyState>=2){ put(T.wall,video.el,true); video.live=true; video.fresh=false; }
    piece.forEach((p,i)=>{ const k=i*10,s=(i===solo.i&&solo.e>.002)?0:p.s; inst.set([home[i][0],home[i][1],p.l,p.t,p.r,p.k,p.g,p.d,i,Math.max(0,s)],k); }); inst.set([0,0,0,0,0,0,0,0,0,1],1210);
    gl.bindBuffer(gl.ARRAY_BUFFER,ib); gl.bufferSubData(gl.ARRAY_BUFFER,0,inst);
    // shadow map
    const span=Math.hypot(ext[0],ext[1])+1.4,lz=KEY,lx=norm(cross([0,1,0],lz)),ly=cross(lz,lx),le=lz.map(v=>v*30),L=mul(ortho(span,span,1,60),view(le,lx,ly,lz));
    const ribU=p=>{ setU(p,'uRib',rib.x,rib.slant,rib.sway,t); setU(p,'uPull',pull.x,pull.y,pull.s,7.5); setU(p,'uRib2',ext[1]+5.5,rib.w,rib.h); };
    const slabOff=1210*4; const bindInst=off=>{ gl.bindBuffer(gl.ARRAY_BUFFER,ib); [[2,4,0],[3,4,16],[4,2,32]].forEach(([l,s,f])=>gl.vertexAttribPointer(l,s,gl.FLOAT,false,40,off+f)); };
    gl.bindFramebuffer(gl.FRAMEBUFFER,sf); gl.viewport(0,0,SM,SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5,2);
    let p=P.pieceS; gl.useProgram(p.p); setU(p,'uVP',L); setU(p,'uSolo',0); setU(p,'uModel',IDENT); gl.bindVertexArray(pv); bindInst(0); gl.drawElementsInstanced(gl.TRIANGLES,pm.i.length,gl.UNSIGNED_SHORT,0,121); gl.bindVertexArray(slab.v); bindInst(slabOff); gl.drawElementsInstanced(gl.TRIANGLES,slab.n,gl.UNSIGNED_SHORT,0,1);
    if(rib.on){ p=P.ribS; gl.useProgram(p.p); ribU(p); setU(p,'uVP',L); gl.bindVertexArray(rva); gl.drawElements(gl.TRIANGLES,ri.length,gl.UNSIGNED_SHORT,0); } gl.disable(gl.POLYGON_OFFSET_FILL);
    // colour
    gl.bindFramebuffer(gl.FRAMEBUFFER,R.ms.f); gl.viewport(0,0,W,H); const bk=o.back; gl.clearColor(bk[0],bk[1],bk[2],90); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const common=p=>{ gl.useProgram(p.p); setU(p,'uVP',VP); setU(p,'uEye',...eye); setU(p,'uKey',...KEY); setU(p,'uWarm',look.warm); setU(p,'uLVP',L); samp(p,'uShadow',0,st); };
    p=P.ground; common(p); setU(p,'uBack',...bk); setU(p,'uExt',...ext); gl.bindVertexArray(gva); gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    p=P.piece; common(p); ribU(p); samp(p,'uWall',1,T.wall); samp(p,'uMark',2,T.mark); samp(p,'uAtlas',3,T.atlas); setU(p,'uHalf',HX-GAP,HY-GAP); setU(p,'uSweep',rib.on?look.sweep:0); setU(p,'uSolo',0); setU(p,'uModel',IDENT); setU(p,'uFrame',0); setU(p,'uTime',t); setU(p,'uHot',hot.x,hot.y,hot.s); setU(p,'uPic',look.pic);
    gl.enable(gl.CULL_FACE); gl.bindVertexArray(pv); bindInst(0); gl.drawElementsInstanced(gl.TRIANGLES,pm.i.length,gl.UNSIGNED_SHORT,0,121); setU(p,'uPic',0); gl.bindVertexArray(slab.v); bindInst(slabOff); gl.drawElementsInstanced(gl.TRIANGLES,slab.n,gl.UNSIGNED_SHORT,0,1); gl.disable(gl.CULL_FACE);
    if(rib.on){ p=P.rib; common(p); ribU(p); gl.bindVertexArray(rva); gl.drawElements(gl.TRIANGLES,ri.length,gl.UNSIGNED_SHORT,0); }
    if(solo.i>=0&&solo.e>.002){ gl.clear(gl.DEPTH_BUFFER_BIT); p=P.piece; common(p); ribU(p); samp(p,'uWall',1,T.wall); samp(p,'uMark',2,T.mark); samp(p,'uAtlas',3,T.atlas); setU(p,'uPic',1); setU(p,'uSolo',1); setU(p,'uSweep',0); setU(p,'uModel',soloM()); setU(p,'uFrame',solo.frame); const k=solo.i*40; const sv=inst.slice(solo.i*10,solo.i*10+10); sv[4]=1; sv[6]=.0; sv[7]=0; sv[9]=1; gl.bindBuffer(gl.ARRAY_BUFFER,ib); gl.bufferSubData(gl.ARRAY_BUFFER,k,sv); gl.bindVertexArray(pv); bindInst(k); gl.enable(gl.CULL_FACE); gl.drawElementsInstanced(gl.TRIANGLES,pm.i.length,gl.UNSIGNED_SHORT,0,1); gl.disable(gl.CULL_FACE); }
    gl.bindVertexArray(eva); gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,R.a.f); gl.blitFramebuffer(0,0,W,H,0,0,W,H,gl.COLOR_BUFFER_BIT,gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.ms.f); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST); const pass=(p,src,dst,f)=>{ gl.bindFramebuffer(gl.FRAMEBUFFER,dst?dst.f:null); gl.viewport(0,0,dst?dst.w:W,dst?dst.h:H); gl.useProgram(p.p); samp(p,'uT',0,src.t); f&&f(p); gl.drawArrays(gl.TRIANGLES,0,3); };
    pass(P.down,R.a,R.q1,p=>setU(p,'uPx',1/W,1/H)); pass(P.blur,R.q1,R.q2,p=>setU(p,'uPx',1/R.q1.w,0)); pass(P.blur,R.q2,R.q1,p=>setU(p,'uPx',0,1/R.q1.h));
    pass(P.down,R.q1,R.e1,p=>setU(p,'uPx',.5/R.q1.w,.5/R.q1.h)); for(let k=0;k<2;k++){ pass(P.blur,R.e1,R.e2,p=>setU(p,'uPx',(1+k*.8)/R.e1.w,0)); pass(P.blur,R.e2,R.e1,p=>setU(p,'uPx',0,(1+k*.8)/R.e1.h)); }
    pass(P.out,R.a,null,p=>{ samp(p,'uB',1,R.q1.t); samp(p,'uB2',2,R.e1.t); setU(p,'uFocus',Math.max(.5,cam.dist+cam.fd)); setU(p,'uAper',mix(cam.ap,0,clamp(solo.e))); setU(p,'uTime',t); setU(p,'uDark',look.dark*(1-.0*solo.e)); }); S.frames++; };
  // ---------- loop with an even step and a quality governor ----------
  let raf=0,last=0; const hold={on:false}, gov={n:0,s:0,was:0,q:1,good:0,ups:0,rest:0};
  // every 36 frames: too slow, then fewer pixels; if that did not help, the limit is elsewhere (a 30 fps battery cap, say), so put them back
  const judge=ms=>{ if(ms>400) return; gov.s+=ms; if(++gov.n<36) return; const a=gov.s/gov.n; gov.n=gov.s=0;
    if(gov.was){ const b=gov.was; gov.was=0; if(a>b*.93){ S.q=gov.q; gov.rest=14; return; } }
    if(gov.rest>0){ gov.rest--; return; }
    if(a>20.5&&S.q>.5){ gov.q=S.q; gov.was=a; gov.good=0; S.q=Math.max(.5,S.q-.16); } else if(a<17.4&&S.q<1&&gov.ups<2&&++gov.good>8){ gov.good=0; gov.ups++; S.q=Math.min(1,S.q+.16); } };
  const tick=now=>{ raf=0; if(!S.on||S.lost) return; const dt=Math.min(.05,(now-last)/1000||.016); const raw=now-last; last=now; if(!hold.on){ S.time+=dt; if(S.scene) S.scene(dt,S.time); step(dt); draw(); judge(raw); } if(!S.lost) raf=requestAnimationFrame(tick); };
  const wake=()=>{ if(S.on&&!raf&&!S.lost){ last=performance.now(); gov.n=gov.s=0; raf=requestAnimationFrame(tick); } };
  let atlasN=0; const setAtlas=(url,cb,bad)=>{ const n=++atlasN; image(url,i=>{ if(n!==atlasN) return; put(T.atlas,i,true); cb&&cb(); },()=>{ if(n===atlasN) bad&&bad(); }); };
  const run=on=>{ if(S.on===on) return; S.on=on; playVideo(on); if(on) wake(); };
  canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); fail(); });
  const freeze=(scene,time,extra)=>{ hold.on=true; S.time=time; if(S.scene) S.scene(0,time); if(extra) extra(); settle(); draw(); };
  return {S,cam,want,piece,rib,pull,hot,solo,look,home,mouse,layout,lay,ext:()=>ext,pick,ground,project,run,wake,draw,step,settle,freeze,hold,video,setAtlas,unit:[HX*2,HY*2],aspect:()=>canvas.clientWidth/canvas.clientHeight,playVideo,gl};
}
window.Bar={create,clamp,mix,smooth};
})();
