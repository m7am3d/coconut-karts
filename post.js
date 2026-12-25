// The picture after the scene is drawn: contact shading, bloom, light shafts, the long lens, then one pass for speed, drops on the glass, tone and grade.
// It also keeps each picture for the mirrors of the next frame (mirror.js).
import * as THREE from 'three';
import { ID } from './world.js';
import { mirrorUniforms as mu, liveUniforms, makeLive, MOVERS } from './mirror.js';

const MAX_BLUR = 5; // lens blur radius at infinity for amount 1, in half-size pixels at 1330 lines

const VERT = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';

// a broken or endless value in one pixel would spread through every later pass
const SAFE = 'vec3 safe(vec3 c){float m=max(c.r,max(c.g,c.b));return m>=0.&&m<200.?c:vec3(isinf(m)||m>=200.?6.:0.);}';

// half size, in one go: the picture as the next frame's mirrors see it (with smaller levels below), and the view depth from the top-left pixel of each 2x2 block
const HALF = `${SAFE}
uniform sampler2D tMap;uniform highp sampler2D tDepth;uniform vec2 nearFar,texel;
layout(location=0)out vec4 kept;layout(location=1)out highp vec4 depth;
void main(){
  float d=texelFetch(tDepth,min(ivec2(gl_FragCoord.xy)*2,textureSize(tDepth,0)-1),0).r;
  depth=vec4(d>=1.?1e5:nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x)),0.,0.,1.);
  kept=vec4(min(safe(texture2D(tMap,gl_FragCoord.xy*2.*texel).rgb),vec3(30.)),1.);
}`;

// light shafts, quarter size: how much bright sky lies on the way from here to the sun, which may stand a little outside the picture
const SHAFTS = `
uniform sampler2D tMap;uniform highp sampler2D tZ;uniform vec2 texel,sun;uniform float aspect;
void main(){
  vec2 uv=gl_FragCoord.xy*texel,way=sun-uv;vec2 lim=(step(0.,way)-uv)/(way+vec2(1e-5));float reach=min(1.,min(lim.x,lim.y)),s=0.,w=0.;
  float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));way*=reach*min(1.,.75/max(length(way*reach),1e-3));
  for(float i=0.;i<20.;i++){float k=(i+j)/20.,f=1.-k*.6;vec2 q=uv+way*k;float open=smoothstep(300.,900.,textureLod(tZ,q,0.).r);s+=open*f*exp(-3.*length((q-sun)*vec2(aspect,1.)));w+=f;}
  gl_FragColor=vec4(vec3(s/w),1.);
}`;

// ambient obscurance on a spiral of 10 taps, turned in a 4x4 pattern that the next pass averages away
const AO = `
uniform highp sampler2D tZ;uniform vec2 full,lens;uniform float pixels;
const float RADIUS=.55,TAPS=10.;
vec3 at(ivec2 p,ivec2 top){p=clamp(p,ivec2(0),top);float z=texelFetch(tZ,p,0).r;return vec3(((vec2(p)*2.+.5)/full*2.-1.)*lens*z,-z);}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tZ,0)-1;vec3 c=at(p,top);float z=-c.z;
  if(z>90.){gl_FragColor=vec4(1.,min(z,6e4),0.,1.);return;}
  vec3 r=at(p+ivec2(1,0),top)-c,l=c-at(p-ivec2(1,0),top),u=at(p+ivec2(0,1),top)-c,d=c-at(p-ivec2(0,1),top);
  bool right=p.x==0||p.x<top.x&&abs(r.z)<abs(l.z),up=p.y==0||p.y<top.y&&abs(u.z)<abs(d.z);
  vec3 n=normalize(cross(right?r:l,up?u:d));
  ivec2 q=p&3;float turn=float(((q.x^q.y)<<2|q.y&3)&15)/16.,reach=min(RADIUS*pixels/z,90.),r2=RADIUS*RADIUS,sum=0.;
  for(float i=0.;i<TAPS;i++){
    float k=(i+.3+turn*.7)/TAPS,a=(k*3.+turn)*6.28318;
    vec3 v=at(p+ivec2(vec2(cos(a),sin(a))*k*max(reach,3.)),top)-c;
    float vv=dot(v,v),f=max(r2-vv,0.)/r2;
    sum+=f*f*f*max(dot(v,n)-.008-.0012*z,0.)/(vv+.004)*RADIUS;
  }
  float ao=max(0.,1.-sum*2.2/TAPS);
  gl_FragColor=vec4(mix(ao,1.,smoothstep(50.,90.,z)),z,0.,1.);
}`;

const AO_BLUR = `
uniform highp sampler2D tAO;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tAO,0)-1;vec2 c=texelFetch(tAO,p,0).rg;float s=c.r,w=1.;
  for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){
    if(x==0&&y==0)continue;
    vec2 t=texelFetch(tAO,clamp(p+ivec2(x,y),ivec2(0),top),0).rg;float k=max(0.,1.-abs(t.g-c.g)/(.04*c.g+.04));s+=t.r*k;w+=k;
  }
  gl_FragColor=vec4(s/w,c.g,0.,1.);
}`;

// highlights only; weighting each tap by its brightness keeps single hot pixels from flickering
const BRIGHT = `${SAFE}
uniform sampler2D tMap;uniform vec2 texel;uniform float glow;
vec4 tap(vec2 uv){vec3 c=min(safe(texture2D(tMap,uv).rgb),vec3(24.));float l=max(c.r,max(c.g,c.b)),k=clamp(l-glow,0.,1.2);k=max(k*k/2.4,l-glow-1.2);return vec4(c*max(k,0.)/max(l,1e-3),1.)/(1.+l);}
void main(){vec2 uv=gl_FragCoord.xy*4.*texel;vec4 s=tap(uv+texel*vec2(-1.,-1.))+tap(uv+texel*vec2(1.,-1.))+tap(uv+texel*vec2(-1.,1.))+tap(uv+texel);gl_FragColor=vec4(s.rgb/s.a,1.);}`;

const DOWN = `
uniform sampler2D tMap;uniform vec2 texel;
void main(){vec2 uv=gl_FragCoord.xy*2.*texel;vec3 s=texture2D(tMap,uv).rgb*4.;
s+=texture2D(tMap,uv+texel*vec2(-1.,-1.)).rgb+texture2D(tMap,uv+texel*vec2(1.,-1.)).rgb+texture2D(tMap,uv+texel*vec2(-1.,1.)).rgb+texture2D(tMap,uv+texel).rgb;gl_FragColor=vec4(s/8.,1.);}`;

// added onto the next larger level
const UP = `
uniform sampler2D tMap;uniform vec2 texel;
void main(){vec2 uv=gl_FragCoord.xy*.5*texel;vec3 s=vec3(0.);
for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)s+=texture2D(tMap,uv+texel*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y)));gl_FragColor=vec4(s/16.*.8,1.);}`;

// signed blur radius, negative in front of the focus
const BLUR = 'uniform vec2 focus;float blurAt(float z){float k=(z-focus.x)/z;return clamp(sign(k)*max(abs(k)-.05,0.),-1.,1.)*focus.y;}';

const LENS_IN = `${BLUR}${SAFE}
uniform sampler2D tMap;uniform highp sampler2D tAO;uniform vec2 texel;
void main(){
  vec2 a=texelFetch(tAO,ivec2(gl_FragCoord.xy),0).rg;
  vec3 c=min(safe(texture2D(tMap,gl_FragCoord.xy*2.*texel).rgb),vec3(16.))*a.r;
  gl_FragColor=vec4(c,blurAt(a.g));
}`;

// blurred colour, with how far blur from in front reaches over this pixel
const LENS = `
uniform sampler2D tMap;uniform vec2 texel;uniform float reach;
void main(){
  vec2 uv=gl_FragCoord.xy*texel;vec4 c=texture2D(tMap,uv);float own=abs(c.a),w=1.,front=max(-c.a,0.);vec3 s=c.rgb;
  for(float i=0.;i<22.;i++){
    float r=sqrt((i+.5)/22.)*reach,a=i*2.39996;vec4 t=texture2D(tMap,uv+vec2(cos(a),sin(a))*r*texel);
    float size=t.a<0.?-t.a:min(t.a,own),k=smoothstep(r-1.,r+.5,size);
    s+=t.rgb*k;w+=k;front+=t.a<0.?k*-t.a/8.:0.;
  }
  gl_FragColor=vec4(s/w,min(front,reach));
}`;

const FINAL = `${BLUR}${SAFE}
uniform vec2 origin;
#define PX (gl_FragCoord.xy-origin)
uniform sampler2D tMap,tBloom,tLens,tKept,tShafts;uniform highp sampler2D tAO,tDepth;uniform vec2 texel,nearFar;uniform float frame,aspect,speed,wet,time,bloom,vignette,saturation,contrast;uniform vec3 shafts,shadows,lights;
// drops on the glass: xy = how far they bend the view, z = how much drop there is
vec3 drops(vec2 uv){
  vec3 o=vec3(0.);for(float n=0.;n<2.;n++){
    float s=n<1.?7.:13.;vec2 p=uv*vec2(aspect,1.)*s;p.y+=n<1.?time*.35:0.;p.x+=n*3.7;vec2 c=floor(p),f=fract(p)-.5;vec3 h=fract(sin(vec3(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)),dot(c,vec2(41.3,289.1))))*43758.5453);
    float life=fract(h.z*7.+time*(.12+.1*h.x)),r=(.1+.2*h.x)*step(h.y,wet*.75)*smoothstep(0.,.08,life)*smoothstep(1.,.6,life);vec2 d=(f-(h.xy-.5)*.5)*vec2(1.,.8);float l=length(d),k=smoothstep(r,r*.75,l)*step(.01,r);
    o=mix(o,vec3(-d/s*2.4*(l/max(r,.01)),1.),k);
  }return o;
}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float squash(ivec2 p,ivec2 top){float l=luma(safe(texelFetch(tMap,clamp(p,ivec2(0),top),0).rgb));return l/(1.+l);}
#ifdef FULL
float shade(ivec2 p,float z){
  if(z>90.)return 1.;
  float s=0.,w=1e-4;ivec2 h=p>>1,o=p&1,top=textureSize(tAO,0)-1;
  for(int y=0;y<=o.y;y++)for(int x=0;x<=o.x;x++){
    vec2 t=texelFetch(tAO,min(h+ivec2(x,y),top),0).rg;float k=1./(.02+abs(t.g-z)/(.01*z+.01));s+=t.r*k;w+=k;
  }
  return .2+.8*s/w;
}
#endif
void main(){
  ivec2 p=ivec2(PX),top=textureSize(tMap,0)-1;vec2 uv=PX*texel;
  vec3 c=safe(texelFetch(tMap,p,0).rgb);

  vec3 glass=vec3(0.);if(wet>0.)glass=drops(uv);
  float l=luma(c),m=l/(1.+l),a=squash(p+ivec2(1,0),top),b=squash(p-ivec2(1,0),top),d=squash(p+ivec2(0,1),top),e=squash(p-ivec2(0,1),top);
  float low=min(m,min(min(a,b),min(d,e))),high=max(m,max(max(a,b),max(d,e)));
  if(high-low<.005){ // smooth sky: spread the steps of the compact colour format
    float t=hash(PX+frame*5.3)*6.28318;vec2 o=vec2(cos(t),sin(t))*texel*9.;
    vec3 wide=(texture2D(tMap,uv+o).rgb+texture2D(tMap,uv-o).rgb)*.5;c=mix(c,wide,step(abs(wide-c),c*.025));
  }
  float crisp=clamp(m+(m-(a+b+d+e)*.25)*.45,low,high);
  c*=crisp/(1.-crisp)/max(l,1e-4);

  if(speed>0.){ // towards the edges the picture is drawn out
    vec2 out2=uv-vec2(.5,.54);float far=smoothstep(.25,1.,length(out2*vec2(min(aspect,1.8)/1.8,out2.y<0.?.45:.9)*2.)); // less below the middle, where the player's kart is
    if(far>0.){vec3 sum=vec3(0.);float j=hash(PX+frame*3.1);for(float i=0.;i<8.;i++)sum+=texture2D(tKept,uv-out2*speed*far*.11*(i+j)/8.).rgb;c=mix(c,sum/8.,min(1.,far*speed*2.5));}
  }
  #ifdef FULL
  float z=nearFar.x*nearFar.y/(nearFar.y-texelFetch(tDepth,p,0).r*(nearFar.y-nearFar.x)),ao=shade(p,z);ao=mix(ao,1.,smoothstep(.5,2.6,l)*.55); // sunlit surfaces keep most of their light
  c*=mix(vec3(ao),vec3(1.),(1.-ao)*c/(c+1.)*.6);            // and light bounces between bright neighbours
  #endif
  #ifdef LENS
  vec4 soft=texture2D(tLens,uv);c=mix(c,soft.rgb,clamp(max(abs(blurAt(z)),soft.a)-.35,0.,1.));
  #endif

  if(glass.z>0.){vec2 g=clamp(uv+glass.xy,.002,.998);c=mix(c,textureLod(tKept,g,1.).rgb*1.12,glass.z*.92);}
  c+=texture2D(tBloom,uv).rgb*bloom;
  if(shafts.r>0.)c+=shafts*texture2D(tShafts,uv).r;
  vec2 v=(uv-.5)*vec2(min(aspect,1.8)/1.8,1.);float r=dot(v,v);c*=1.-(.62*r*r+.16*r)*vignette;

  float g=luma(c);
  c=max(mix(vec3(g),c,saturation),0.);
  c*=pow(max(g,1e-3)/.35,contrast);
  c*=mix(shadows,lights,smoothstep(.02,.9,g));

  #ifdef TONE_MAPPING
  c=toneMapping(c);
  #endif
  c=linearToOutputTexel(vec4(c,1.)).rgb;
  vec2 s=PX+vec2(frame*37.,frame*17.);float n=hash(s)+hash(s+71.7)-1.,y=luma(c);
  gl_FragColor=vec4(c+n*(1.+3.2*y*(1.-y))/255.,1.);
}`;

// the colour grade of each map; post.grade('neon'), or your own values on top: post.grade({ ...GRADES.neon, bloom: .2 })
// shadows, lights: colour of the dark and the bright parts; contrast 0 = as drawn; glow = brightness where bloom starts, bloom = its strength; shafts = light shafts from the sun
export const GRADES = {
  plain: { saturation: 1.07, contrast: 0, shadows: [0.965, 1, 1.055], lights: [1.022, 1, 0.968], vignette: 1, bloom: 0.05, glow: 1.7, shafts: 0.5 },
  island: { saturation: 1.12, contrast: 0.05, shadows: [0.95, 0.99, 1.1], lights: [1.035, 1, 0.95], vignette: 1, bloom: 0.06, glow: 1.6, shafts: 0.28 },
  frost: { saturation: 1.1, contrast: 0.07, shadows: [0.93, 0.98, 1.12], lights: [1.05, 1, 0.94], vignette: 1, bloom: 0.055, glow: 2, shafts: 0.3 },
  neon: { saturation: 1.14, contrast: 0.06, shadows: [0.97, 0.95, 1.12], lights: [1.02, 1, 1], vignette: 1.2, bloom: 0.13, glow: 0.95, shafts: 0 },
};

export function makePost(renderer, scene, camera) {
  const quadScene = new THREE.Scene(), quadCam = new THREE.Camera(), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(geo); quad.frustumCulled = false; quadScene.add(quad); quadScene.matrixWorldAutoUpdate = false;

  const u = v => ({ value: v }), nearFar = u(new THREE.Vector2()), lens = u(new THREE.Vector2()), focusAt = u(new THREE.Vector2(10, 0));
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const target = (type, format, filter, extra) => new THREE.WebGLRenderTarget(1, 1, { type, format, minFilter: filter, magFilter: filter, depthBuffer: false, ...extra });

  const depth = new THREE.DepthTexture(1, 1, THREE.FloatType);
  // 4x multisampling with 11-bit floats: 16-bit ones cost 0.8 ms more on an M4 for no visible gain once dithered
  const hdr = target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter, { depthBuffer: true, depthTexture: depth, samples: 4 });
  const half = target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter, { count: 2 }), [keptMap, zMap] = half.textures; // half size: the picture, and the depth
  keptMap.generateMipmaps = true; keptMap.minFilter = THREE.LinearMipmapLinearFilter; Object.assign(zMap, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const aoA = target(THREE.HalfFloatType, THREE.RGFormat, THREE.NearestFilter), aoB = aoA.clone();
  const lensA = target(THREE.HalfFloatType, THREE.RGBAFormat, THREE.LinearFilter), lensB = lensA.clone();
  const bloom = [0, 1, 2, 3, 4].map(() => target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter));

  const shaftsAt = target(THREE.HalfFloatType, THREE.RedFormat, THREE.LinearFilter);

  const hdrTexel = u(new THREE.Vector2()), halfTexel = u(new THREE.Vector2()), full = u(new THREE.Vector2());
  const mat = {
    half: pass(HALF, { tMap: u(hdr.texture), tDepth: u(depth), nearFar, texel: hdrTexel }, { glslVersion: THREE.GLSL3 }),
    ao: pass(AO, { tZ: u(zMap), full, lens, pixels: u(1) }),
    aoBlur: pass(AO_BLUR, { tAO: u(aoA.texture) }),
    bright: pass(BRIGHT, { tMap: u(hdr.texture), texel: hdrTexel, glow: u(1.7) }),
    shafts: pass(SHAFTS, { tMap: u(null), tZ: u(zMap), texel: u(new THREE.Vector2()), sun: u(new THREE.Vector2()), aspect: u(1) }),
    down: pass(DOWN, { tMap: u(null), texel: u(new THREE.Vector2()) }),
    up: pass(UP, { tMap: u(null), texel: u(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
    lensIn: pass(LENS_IN, { tMap: u(hdr.texture), tAO: u(aoB.texture), texel: hdrTexel, focus: focusAt }),
    lens: pass(LENS, { tMap: u(lensA.texture), texel: halfTexel, reach: u(1) }),
  };
  const finalUniforms = { focus: focusAt, tMap: u(hdr.texture), tBloom: u(bloom[0].texture), tLens: u(lensB.texture), tAO: u(aoB.texture), tDepth: u(depth), texel: hdrTexel, nearFar, origin: u(new THREE.Vector2()), frame: u(0), aspect: u(1),
    tKept: u(keptMap), tShafts: u(shaftsAt.texture), speed: u(0), wet: u(0), time: u(0), shafts: u(new THREE.Color(0, 0, 0)), bloom: u(0.05), vignette: u(1), saturation: u(1), contrast: u(0), shadows: u(new THREE.Vector3()), lights: u(new THREE.Vector3()) };
  const final = [{}, { FULL: 1 }, { FULL: 1, LENS: 1 }].map(defines => pass(FINAL, finalUniforms, { defines, toneMapped: true }));

  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quadScene, quadCam); };
  const step = (material, from, to) => { material.uniforms.tMap.value = from.texture; material.uniforms.texel.value.set(1 / from.width, 1 / from.height); draw(material, to); };
  let quality = 2, blur = 0;

  // what the mirrors of the next frame look into
  const eye = new THREE.Vector3(), ahead = new THREE.Vector3(), oldEye = new THREE.Vector3(1e9, 0, 0), oldAhead = new THREE.Vector3(), at = new THREE.Vector3(); let followed = [], before = [], known = false; const live = makeLive(renderer, scene);
  const mine = { view: new THREE.Matrix4(), lens: new THREE.Vector2(1, 1), size: new THREE.Vector2(1, 1) }; mu.uMirrorOn.value = 0; // each picture on the screen has its own mirrors
  function look() { // before the scene is drawn: has the camera jumped, and how far did the karts move
    camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(ahead);
    if (eye.distanceToSquared(oldEye) > 36 || ahead.dot(oldAhead) < 0.8) known = false; oldEye.copy(eye); oldAhead.copy(ahead);
    mu.uMirrorOn.value = known && quality > 0 ? 1 : 0; mu.uMirrorMap.value = keptMap; mu.uMirrorZ.value = zMap; mu.uMirrorView.value.copy(mine.view); mu.uMirrorLens.value.copy(mine.lens); mu.uMirrorSize.value.copy(mine.size); mu.uMirrorSteps.value = quality === 2 ? 9 : 6;
    let n = 0; followed.forEach((f, i) => { // only the ones near enough to notice
      at.copy(f.isObject3D ? f.position : f); const old = before[i] ||= at.clone(); if (n < MOVERS && at.distanceToSquared(eye) < 3600) { const m = mu.uMirrorMove.value[n].subVectors(at, old); if (m.lengthSq() > 9) m.set(0, 0, 0); mu.uMirrorAt.value[n++].copy(at); } old.copy(at); }); mu.uMirrorCount.value = n;
  }
  function keep() {
    const e = camera.projectionMatrix.elements; mine.view.copy(camera.matrixWorldInverse); mine.lens.set(e[0], e[5]); known = true;
  }

  let style = GRADES.plain;
  function grade(g = {}) { // a name out of GRADES, or values that differ from the grade of the loaded map; {} = the map's own
    style = { ...GRADES.plain, ...(typeof g === 'string' ? GRADES[g] : { ...GRADES[ID], ...g }) }; const f = finalUniforms; for (const k of ['bloom', 'vignette', 'saturation', 'contrast']) f[k].value = style[k]; f.shadows.value.set(...style.shadows); f.lights.value.set(...style.lights); mat.bright.uniforms.glow.value = style.glow;
  }
  grade('plain');
  const toSun = new THREE.Vector3();
  function shafts() { // only while the sun is in the picture or not far outside
    const color = finalUniforms.shafts.value.setRGB(0, 0, 0), light = scene.children.find(o => o.isDirectionalLight); if (!light || style.shafts <= 0 || quality < 2) return;
    toSun.subVectors(light.position, light.target.position).normalize(); const facing = toSun.dot(ahead); if (facing < 0.25) return;
    toSun.multiplyScalar(1000).add(eye).project(camera); const x = toSun.x, y = toSun.y, out = Math.max(Math.abs(x), Math.abs(y)), k = style.shafts * THREE.MathUtils.smoothstep(2.6 - out, 0, 1.5) * THREE.MathUtils.smoothstep(facing, 0.25, 0.6); if (k < 0.01) return;
    mat.shafts.uniforms.sun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5); mat.shafts.uniforms.texel.value.set(1 / shaftsAt.width, 1 / shaftsAt.height); mat.shafts.uniforms.aspect.value = camera.aspect; draw(mat.shafts, shaftsAt); color.copy(light.color).multiplyScalar(k);
  }

  function effects() {
    draw(mat.bright, bloom[0]);
    for (let i = 1; i < bloom.length; i++) step(mat.down, bloom[i - 1], bloom[i]);
    for (let i = bloom.length - 1; i > 0; i--) step(mat.up, bloom[i], bloom[i - 1]);
    const tan = 1 / camera.projectionMatrix.elements[5];
    nearFar.value.set(camera.near, camera.far); lens.value.set(tan * camera.aspect, tan); mat.ao.uniforms.pixels.value = half.height / (2 * tan);
    draw(mat.half, half); keep(); shafts(); if (quality < 2) return final[0];
    draw(mat.ao, aoA); draw(mat.aoBlur, aoB);
    if (blur < 0.02) return final[1];
    focusAt.value.y = mat.lens.uniforms.reach.value = blur * MAX_BLUR * hdr.height / 1330;
    draw(mat.lensIn, lensA); draw(mat.lens, lensB);
    return final[2];
  }

  return {
    render(part = null) { // part: { x, w, h } in page pixels when this picture fills only a part of the canvas
      const { info, autoClear } = renderer, auto = info.autoReset;
      info.autoReset = false; if (!part?.x) info.reset(); // so renderer.info covers the whole frame
      look(); renderer.setRenderTarget(null); if (part) { renderer.setViewport(part.x, 0, part.w, part.h); renderer.setScissor(part.x, 0, part.w, part.h); } renderer.setScissorTest(!!part); finalUniforms.origin.value.set(part ? Math.floor(part.x * renderer.getPixelRatio()) : 0, 0);
      if (quality === 0) { liveUniforms.uLiveOn.value = 0; renderer.render(scene, camera); info.autoReset = auto; return; }
      hdr.resolveDepthBuffer = true;
      const kart = followed[0]; if (quality === 2 && kart && scene.environment) live.step(kart.isObject3D ? kart.position : kart, followed); else liveUniforms.uLiveOn.value = 0;
      renderer.setRenderTarget(hdr); renderer.render(scene, camera);
      renderer.autoClear = false;
      const last = effects();
      finalUniforms.time.value = performance.now() / 1000 % 1000; finalUniforms.frame.value = (finalUniforms.frame.value + 1) % 61;
      draw(last, null);
      renderer.autoClear = autoClear; info.autoReset = auto;
    },
    setSize(w, h, pixelRatio = 1) {
      const W = Math.max(1, Math.floor(w * pixelRatio)), H = Math.max(1, Math.floor(h * pixelRatio)), hw = Math.ceil(W / 2), hh = Math.ceil(H / 2);
      hdr.setSize(W, H); known = false; mine.size.set(hw, hh); for (const t of [half, aoA, aoB, lensA, lensB]) t.setSize(hw, hh);
      bloom.forEach((t, i) => t.setSize(Math.ceil(W / (4 << i)), Math.ceil(H / (4 << i))));
      hdrTexel.value.set(1 / W, 1 / H); halfTexel.value.set(1 / hw, 1 / hh); full.value.set(W, H); finalUniforms.aspect.value = W / H; shaftsAt.setSize(Math.ceil(W / 4), Math.ceil(H / 4));
    },
    setQuality(q) { quality = q; known = false; live.reset(); },
    cut() { known = false; live.reset(); },      // the camera jumped or the map changed (big jumps are noticed by themselves)
    follow(list) { followed = list; before = []; live.reset(); }, // the karts (Object3D or Vector3, at most 6), the player's own first: their reflections stay under them, and the lacquer of all shows what is around the first one
    speed(v) { finalUniforms.speed.value = Math.min(1, Math.max(0, v)); },   // 0..1, the edges of the picture are drawn out; leave it at 0 for people who want less motion
    wet(v) { finalUniforms.wet.value = Math.min(1, Math.max(0, v)); },       // 0..1, water drops on the lens
    grade,
    focus({ distance = 10, amount = 0 }) { focusAt.value.x = distance; blur = Math.min(1, Math.max(0, amount)); },
  };
}
