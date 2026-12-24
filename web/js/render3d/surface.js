// Materials for floors, borders, ground, water and lava. Everything is drawn
// from world coordinates in the shader: no textures, sharp at any distance.

import * as T from '../../vendor/three.bundle.js';

const LIB = /* glsl */ `
varying vec3 vW; varying vec3 vWN;
uniform int uKind; uniform vec3 uA; uniform vec3 uB; uniform float uT; uniform vec4 uHoles[8]; uniform vec3 uAcc;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ return vec2(h2(p),h2(p+17.3)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.5+vn(p*2.03+5.)*.25+vn(p*4.1+9.)*.125+vn(p*8.2+3.)*.0625; }
vec3 voro(vec2 p){ vec2 n=floor(p),f=fract(p); vec2 mg,mr; float md=8.; vec2 id=n;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 r=g+h22(n+g)*.8+.1-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;id=n+g;} }
 float e=8.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 r=g+h22(n+g)*.8+.1-f; if(dot(mr-r,mr-r)>.0001) e=min(e,dot(.5*(mr+r),normalize(r-mr))); } return vec3(e,h2(id),sqrt(md)); }
float gRough; float gGlow; vec3 gEmit;
// returns height for the bump map, writes the colour
float surf(inout vec3 c){
  vec2 p=vW.xz; float far=length(vViewPosition); float near=clamp(1.4-far*.07,0.,1.); gRough=1.; gGlow=0.; gEmit=vec3(0.); float h=0.;
  if(uKind==0){ // turf: mown squares and a felt-like nap
    vec2 g=floor(p); float k=mod(g.x+g.y,2.); c=mix(uA,uB,k); float b=vn(p*vec2(95.,31.)+vec2(0.,p.x*13.)),b2=vn(p*vec2(170.,170.)); float nr=clamp(1.25-far*.14,0.,1.); c*=.93+.12*(b-.5)*nr+.08*(b2-.5)*nr; c*=.93+.14*fbm(p*1.7); h=(b*.6+b2)*.011*near; }
  else if(uKind==1){ // rough
    float b=vn(p*vec2(60.,60.)),b2=vn(p*130.); c=uA*(.6+.55*b+.25*b2); c=mix(c,c*vec3(1.25,1.18,.7),fbm(p*3.)); h=(b+b2*.5)*.045; }
  else if(uKind==2){ // sand
    float r=sin((p.y+fbm(p*1.3)*1.6)*26.); c=vec3(.93,.78,.5)*(.9+.1*r)*(.88+.2*vn(p*160.)); h=r*.012+vn(p*160.)*.008*near; }
  else if(uKind==3){ // ice
    vec3 v=voro(p*1.4); float cr=smoothstep(.035,.0,v.x); float s=smoothstep(.75,.9,vn(p*vec2(6.,60.)))+smoothstep(.8,.95,vn(p.yx*vec2(5.,70.))); c=mix(vec3(.52,.8,.95),vec3(.8,.94,1.),fbm(p*2.)); c=mix(c,vec3(.96,1.,1.),cr*.6+s*.25); gRough=.12+s*.3+cr*.3; h=-cr*.006; }
  else if(uKind==4){ // wooden deck
    float y=p.y*3.; float r=floor(y); float x=p.x*.5+h2(vec2(r,3.)); float gr=vn(vec2(p.x*3.,y*22.)+r*7.)*.6+vn(vec2(p.x*14.,y*70.))*.4; c=mix(vec3(.62,.37,.18),vec3(.8,.53,.29),gr)*(.8+.35*h2(vec2(r,floor(x)))); float e=min(fract(y),1.-fract(y)); float j=min(fract(x),1.-fract(x))*6.; float gap=smoothstep(.0,.06,min(e,j)); c*=.35+.65*gap; h=gap*.02+gr*.006; gRough=.7; float n=length(vec2((fract(x)-.03)*2.,(fract(y)-.5)*.33)); c*=mix(.4,1.,smoothstep(.012,.02,n)); }
  else if(uKind==5){ // goo
    float n=fbm(p*2.+vec2(uT*.08,sin(uT*.2+p.x)*.2)); vec3 v=voro(p*2.2+n); c=mix(uA,uB,n*1.2); float bub=smoothstep(.22,.05,v.z)*step(.6,v.y); c=mix(c,vec3(1.),bub*.25); gRough=.08; h=n*.09+bub*.03; }
  else if(uKind==6){ // border stones
    vec2 q=abs(vWN.y)>.6?p*3.2:vec2(p.x+p.y,vW.y*1.2)*3.2; vec3 v=voro(q); c=mix(uA,uB,v.y)*(.82+.3*fbm(q*4.)); float m=smoothstep(.0,.09,v.x); c*=.5+.5*m; h=m*.022+vn(q*9.)*.006; gRough=.92; }
  else if(uKind==7){ // border planks
    vec2 d=abs(vWN.x)>abs(vWN.z)?p.yx:p; float x=d.x*.7; float k=floor(x); float gr=vn(vec2(d.x*4.,d.y*60.+vW.y*60.)); c=mix(uB,uA,gr)*(.8+.35*h2(vec2(k,2.))); float j=smoothstep(.0,.02,min(fract(x),1.-fract(x))); c*=.4+.6*j; h=gr*.008+j*.01; gRough=.75; }
  else if(uKind==8){ // candy cane
    float s=fract((p.x+p.y)*1.6+vW.y*1.2); float w=fwidth((p.x+p.y)*1.6)+.01; c=mix(uA,uB,smoothstep(.5-w,.5+w,s)*(1.-smoothstep(1.-w,1.,s))); gRough=.12; }
  else if(uKind==9){ // ice blocks
    vec2 q=vec2(p.x+p.y,vW.y*2.)*2.; vec3 v=voro(q*.9); c=mix(uA,uB,.5*fbm(q*2.)+smoothstep(.05,.0,v.x)*.6); gRough=.18; h=v.x*.02; }
  else if(uKind==10){ // bone
    float k=fract((p.x+p.y)*1.4); float n=smoothstep(.12,.0,abs(k-.5)*.9); c=mix(uA,uB,.7*fbm(p*9.)+n*.3); h=n*.03+vn(p*40.)*.004; gRough=.65; }
  else if(uKind==11){ // metal plates with a light strip
    float k=(p.x+p.y)*1.; float j=smoothstep(.0,.03,min(fract(k),1.-fract(k))); c=uA*(.75+.25*j)*(.9+.15*vn(p*vec2(3.,70.))); h=j*.01; gRough=.35; float s=smoothstep(.03,.015,abs(vW.y-gGlow)); }
  else if(uKind==12){ // velvet and light bulbs
    c=uA*(.8+.4*vn(p*50.)); gRough=.7; }
  else if(uKind==13){ // meadow
    float a=fbm(p*.35),b=vn(p*22.),d=vn(p*70.); c=mix(uA,uB,smoothstep(.25,.75,a))*(.7+.35*b+.25*d*near); h=(b+d)*.05; vec3 v=voro(p*2.6); float fl=smoothstep(.1,.06,v.z)*step(.82,v.y); c=mix(c,v.y>.94?vec3(1.,.95,.9):v.y>.88?vec3(1.,.8,.15):uAcc,fl*near); }
  else if(uKind==14){ // beach
    float r=sin((p.x*.4+p.y+fbm(p*.6)*3.)*7.); c=mix(uA,uB,fbm(p*.5))*(.93+.05*r)*(.9+.16*vn(p*90.)); h=r*.02+vn(p*90.)*.01*near; }
  else if(uKind==15){ // frosting
    float a=sin(p.x*2.+sin(p.y*1.3)*2.)+sin(p.y*2.3+sin(p.x*1.1)*2.); c=mix(uA,uB,.5+.25*a); vec3 v=voro(p*3.); vec2 f=v.zz; float sp=smoothstep(.13,.1,v.z)*step(.5,v.y); vec3 sc=v.y>.9?vec3(1.,.85,.2):v.y>.8?vec3(.3,.8,1.):v.y>.7?vec3(.5,.95,.4):v.y>.6?vec3(1.,.3,.45):vec3(.7,.4,1.); c=mix(c,sc,sp); h=a*.05+sp*.03; gRough=.45; }
  else if(uKind==16){ // snow
    float a=fbm(p*.7); c=mix(uB,uA,smoothstep(.2,.6,a)); h=a*.25+vn(p*30.)*.012; float s=step(.985,h2(floor(p*90.)))*near; gEmit=vec3(s*.6); gRough=.8; }
  else if(uKind==17){ // dry earth
    vec3 v=voro(p*.9+fbm(p)*.4); float cr=smoothstep(.05,.0,v.x); c=mix(uA,uB,fbm(p*1.2)+.1*v.y)*(.8+.3*vn(p*30.)); c*=1.-cr*.55; h=-cr*.05+vn(p*30.)*.02; }
  else if(uKind==18){ // moon dust
    float a=fbm(p*.8); vec3 v=voro(p*.55); float r=v.z*(1.4+v.y*2.); float cr=smoothstep(.55,.4,r)-smoothstep(.4,.2,r)*.0; float rim=exp(-pow((r-.5)/.07,2.)); c=mix(uB,uA,a+.25)*(.85+.2*vn(p*40.))*(1.-.22*cr); h=rim*.09-cr*.1+a*.1+vn(p*40.)*.015; }
  else if(uKind==19){ // casino carpet
    vec2 q=p*.8; vec2 g=fract(q)-.5; vec2 i=floor(q); float w=fwidth(q.x)*1.5+.004; float d=abs(abs(g.x)+abs(g.y)-.5); float o=smoothstep(.03+w,.03,d); float r=length(g); float s=cos(atan(g.y,g.x)*4.)*.07+.19; float st=smoothstep(s+w,s,r); c=mix(uA,uA*.55,mod(i.x+i.y,2.)); c=mix(c,uB,max(o,st*.9)); c*=.85+.25*vn(p*110.); h=vn(p*110.)*.012; gRough=.95; }
  else if(uKind==20){ // side walls: layered earth
    float y=vW.y*7.+fbm(p*2.)*1.5; c=uA*(.75+.35*vn(vec2(floor(y),1.))+.2*vn(vec2((p.x+p.y)*9.,y*3.))); h=vn(vec2((p.x+p.y)*9.,y*3.))*.03; }
  else if(uKind==21||uKind==23){ // water
    vec2 q=p*(uKind==23?.45:1.7); float a=fbm(q*2.+uT*.18),b=fbm(q*2.6-uT*.14+4.); float w=a+b; vec3 v=voro(q*1.3+vec2(sin(uT*.5+p.y),cos(uT*.4+p.x))*.18); float ca=pow(smoothstep(.32,.0,v.x),3.); c=mix(uA*.4,uA*1.15,w*.9); c=mix(c,vec3(.85,1.,1.),ca*(uKind==23?.08:.2)*w*w); h=w*.12; gRough=.06; }
  else if(uKind==22){ // lava
    vec2 q=p*1.2; float n=fbm(q*1.5+uT*.06); vec3 v=voro(q+n*.7+vec2(uT*.05,-uT*.03)); float cr=smoothstep(.2,.0,v.x); float hot=clamp(cr*1.3+n*n*.9,0.,1.); c=mix(vec3(.09,.03,.02),vec3(.5,.1,.02),n); gEmit=mix(vec3(0.),mix(vec3(1.7,.22,.02),vec3(2.6,1.3,.25),hot),smoothstep(.15,.9,hot)); h=(1.-cr)*.08; gRough=.9; }
  return h;
}`;

export const KIND = { green: 0, rough: 1, sand: 2, ice: 3, wood: 4, goo: 5, stone: 6, planks: 7, candy: 8, iceblocks: 9, bone: 10, metal: 11, neon: 12, grass: 13, beach: 14, frosting: 15, snow: 16, dirt: 17, moon: 18, carpet: 19, side: 20, water: 21, lava: 22, sea: 23 };
export const clock = { value: 0 };

/** holes: shared array of { x, z, r } that are cut out of the floor. */
export function surface(kind, { a = '#ffffff', b = '#ffffff', accent = '#ff5fa2', holes = null, ...rest } = {}) {
  const wet = ['ice', 'goo', 'candy', 'iceblocks', 'water', 'sea'].includes(kind), metal = kind === 'metal';
  const m = new T.MeshStandardMaterial({ roughness: 1, metalness: metal ? 0.7 : 0, envMapIntensity: wet ? 1.4 : metal ? 1.2 : 0.4, ...rest });
  const u = { uKind: { value: KIND[kind] ?? 0 }, uA: { value: new T.Color(a) }, uB: { value: new T.Color(b) }, uAcc: { value: new T.Color(accent) }, uT: clock, uHoles: { value: holes || NONE } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 w0 = modelMatrix * vec4(transformed, 1.); vW = w0.xyz; vWN = normalize(mat3(modelMatrix) * objectNormal); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LIB}`)
      .replace('#include <clipping_planes_fragment>', holes ? 'for(int i=0;i<8;i++) if(uHoles[i].z>0. && distance(vW.xz,uHoles[i].xy)<uHoles[i].z) discard;' : '')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat bh = surf(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gRough;')
      .replace('#include <normal_fragment_maps>', `{ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); float fd=clamp(1.3-length(sx)*30.,0.,1.); vec3 g=sign(det)*(dFdx(bh)*r1+dFdy(bh)*r2)*fd; normal=normalize(abs(det)*normal-g); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEmit;');
  };
  m.customProgramCacheKey = () => `surface${holes ? 'H' : ''}`;
  m.userData.u = u;
  return m;
}
export const NONE = Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, 0));
