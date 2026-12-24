// One material for everything that is sculpted: standard shading plus
// procedural detail (weave, hair, fur, sequins, hammered metal ...) worked out
// per pixel from the resting position, so it stays sharp at any distance.

import * as T from '../../vendor/three.bundle.js';

export const PATTERN = { none: 0, stripes: 1, plaid: 2, argyle: 3, knit: 4, sequins: 5, metal: 6, fur: 7, hair: 8, leather: 9, dots: 10, skin: 11, wood: 12, cloth: 13, scales: 14, jumper: 15, pinstripe: 16, sparkle: 17 };

/** sRGB hex to linear [r, g, b]. */
export function rgb(hex) { const c = new T.Color(hex); return [c.r, c.g, c.b]; }

const HEAD = /* glsl */ `
varying vec3 vRest; varying float vAO;
uniform int uPat; uniform vec3 uC2; uniform vec3 uC3; uniform float uScale; uniform float uTime; uniform vec3 uRim;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0.,1.);
 float a=mix(mix(h21(i.xy+i.z*7.1),h21(i.xy+e.yx+i.z*7.1),f.x),mix(h21(i.xy+e.xy+i.z*7.1),h21(i.xy+e.yy+i.z*7.1),f.x),f.y);
 float b=mix(mix(h21(i.xy+(i.z+1.)*7.1),h21(i.xy+e.yx+(i.z+1.)*7.1),f.x),mix(h21(i.xy+e.xy+(i.z+1.)*7.1),h21(i.xy+e.yy+(i.z+1.)*7.1),f.x),f.y);
 return mix(a,b,f.z); }
float line(float x, float w){ float d=abs(fract(x)-.5); float a=fwidth(x); return smoothstep(w+a,w-a,d); }
// surface coordinates: around the body and up
vec2 suv(){ return vec2(atan(vRest.x, vRest.z+.02)*.32, vRest.y); }
float detail(vec3 q){
  vec2 u = suv()*uScale; float r = 0.;
  if(uPat==4||uPat==15){ vec2 c=u*vec2(62.,46.); float s=abs(fract(c.x)-.5); r = sin((c.y+s*1.4)*6.283)*.35 - smoothstep(.36,.5,s)*.8; r*=.0011; }
  else if(uPat==5){ vec2 c=u*46.; c.x+=.5*mod(floor(c.y),2.); vec2 f=fract(c)-.5; r=(h21(floor(c))*f.x+(h21(floor(c)+7.)-.5)*f.y*2.)*.006; }
  else if(uPat==6){ r=(n3(q*42.)*.7+n3(q*130.)*.25)*.0009; }
  else if(uPat==7){ r=(n3(q*vec3(170.,46.,170.))+.6*n3(q*vec3(300.,90.,300.)))*.0032; }
  else if(uPat==8){ r=(n3(q*vec3(230.,16.,230.))*.8+n3(q*vec3(90.,6.,90.))*1.3)*.0024; }
  else if(uPat==9){ r=(abs(n3(q*70.)-.5)+.4*n3(q*190.))*.0022; }
  else if(uPat==11){ r=n3(q*260.)*.00035; }
  else if(uPat==12){ r=n3(q*vec3(120.,9.,120.))*.0022; }
  else if(uPat==14){ vec2 c=u*30.; c.x+=.5*mod(floor(c.y),2.); vec2 f=fract(c)-vec2(.5,.1); r=smoothstep(.62,.2,length(f))*.0035; }
  else if(uPat==17){ r=0.; }
  else { vec2 c=u*150.; r=(sin(c.x*6.283)*sin(c.y*6.283))*.00022+n3(q*24.)*.0016; }
  return r;
}
vec3 paint(vec3 c){
  vec2 u=suv()*uScale; vec3 q=vRest;
  if(uPat==1) c=mix(c,uC2,line(u.y*9.,.25));
  else if(uPat==2){ float a=line(u.x*11.,.24),b=line(u.y*11.,.24); c=mix(c,uC2,.5*a+.5*b); c=mix(c,uC3,max(line(u.x*11.+.5,.035),line(u.y*11.+.5,.035))); c*=.94+.06*sin((u.x+u.y)*900.); }
  else if(uPat==3){ vec2 g=vec2(u.x*7.,u.y*5.); vec2 a=vec2(g.x+g.y,g.x-g.y); vec2 i=floor(a); float k=mod(i.x+i.y,2.);
    c=mix(c,uC2,k*step(.5,fract(i.x*.5))+0.); c=mix(c,uC3,.8*max(line(a.x+.0,.03),line(a.y+.0,.03))); }
  else if(uPat==5){ vec2 k=u*46.; k.x+=.5*mod(floor(k.y),2.); float s=h21(floor(k)); c=mix(c*.55,mix(uC2,uC3,h21(floor(k)+3.)),step(.35,s)*.75); }
  else if(uPat==7){ float s=n3(q*vec3(170.,46.,170.)); c*=.62+.7*s; c=mix(c,uC2,.35*n3(q*9.)); }
  else if(uPat==8){ float s=n3(q*vec3(230.,16.,230.)); c=mix(c*.5,mix(c,uC2,.55),s); }
  else if(uPat==9) c*=.8+.35*n3(q*22.);
  else if(uPat==10){ vec2 k=u*13.; k.x+=.5*mod(floor(k.y),2.); float d=length(fract(k)-.5); float w=fwidth(d); c=mix(uC2,c,smoothstep(.27-w,.27+w,d)); }
  else if(uPat==11){ c*=.965+.07*n3(q*30.); }
  else if(uPat==12){ float s=n3(q*vec3(60.,5.,60.)); c=mix(c*.55,c*1.15,s); }
  else if(uPat==6){ c*=.82+.3*n3(q*14.); }
  else if(uPat==14){ vec2 k=u*30.; k.x+=.5*mod(floor(k.y),2.); c=mix(c,uC2,h21(floor(k))*.5); }
  else if(uPat==15){ float y=q.y*uScale; vec2 g=vec2(u.x*26.,y*26.); vec2 i=floor(g); float row=mod(i.y,12.);
    float m=0.; float hx=mod(i.x,6.);
    if(row<1.||row>10.) m=1.; else if(row>2.&&row<8.){ float dx=abs(hx-3.), dy=abs(row-5.); m=step(dx+dy,2.5)*step(.5,dx+dy); if(dx<.5&&dy<.5) m=2.; }
    else if(mod(i.x,2.)<1.&&(row<2.||row>=9.)) m=2.;
    c=m>1.5?uC3:(m>.5?uC2:c); }
  else if(uPat==16) c=mix(c,uC2,line(u.x*26.,.06));
  else if(uPat==17){ vec3 k=floor(q*150.); float s=h21(k.xy+k.z*3.7); c=mix(c,uC2,step(.8,s)*(.4+.6*sin(uTime*3.+s*400.))); }
  else if(uPat==13) c*=.94+.1*n3(q*18.);
  return c;
}
vec3 bumpN(vec3 n, vec3 pos, float h){
  vec3 sx=dFdx(pos), sy=dFdy(pos); float hx=dFdx(h), hy=dFdy(h);
  vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1)*faceDirection;
  float fade = clamp(1.2-length(sx)*140., 0., 1.);
  vec3 g=sign(det)*(hx*r1+hy*r2)*fade; return normalize(abs(det)*n-g);
}
`;

const clock = { value: 0 };
export const tick = (t) => { clock.value = t; };

/**
 * opts: color, pattern, c2, c3, scale, rough, metal, rim, sheen, plus any
 * MeshPhysicalMaterial property.
 */
export function sculptMaterial(opts = {}) {
  const { pattern = 'cloth', c2 = '#ffffff', c3 = '#000000', scale = 1, rough = 0.8, metal = 0, rim, color, ...rest } = opts;
  const phys = rest.clearcoat || rest.sheen || rest.iridescence || rest.transmission;
  const m = new (phys ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)({ vertexColors: true, roughness: rough, metalness: metal, ...rest });
  const u = {
    uPat: { value: PATTERN[pattern] ?? 13 }, uC2: { value: new T.Color(c2) }, uC3: { value: new T.Color(c3) }, uScale: { value: scale }, uTime: clock,
    uRim: { value: new T.Color(rim || (pattern === 'skin' ? '#ff7a50' : '#ffffff')).multiplyScalar(pattern === 'skin' ? 0.16 : 0.045) },
  };
  m.userData.uniforms = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying vec3 vRest; varying float vAO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vAO = ao;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD.replace('*faceDirection', '')}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = paint(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, -vViewPosition, detail(vRest));')
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= vAO; reflectedLight.directDiffuse *= mix(1., vAO, .55); reflectedLight.indirectSpecular *= vAO; reflectedLight.directSpecular *= vAO;
        { float fr = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.5); reflectedLight.indirectDiffuse += uRim * fr * (.4 + diffuseColor.rgb); }`);
  };
  m.customProgramCacheKey = () => 'sculpt';
  return m;
}
