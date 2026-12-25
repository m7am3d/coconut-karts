// Mirrors: what a wet road, ice, water or paint shows of the picture around it: the ray is followed through the last frame's picture and depth.
// post.js fills the uniforms once per frame; while uMirrorOn is 0 (first frame, camera cut, low quality) nothing is found and materials show the sky instead.
import * as THREE from 'three';
export const MOVERS = 6; // karts whose own movement since the last frame is taken out, so that a reflection stays under its kart
const none = () => Array.from({ length: MOVERS }, () => new THREE.Vector3(0, -1e4, 0));
export const mirrorUniforms = {
  uMirrorOn: { value: 0 }, uMirrorSteps: { value: 9 }, uMirrorCount: { value: 0 }, uMirrorMap: { value: null }, uMirrorZ: { value: null },
  uMirrorView: { value: new THREE.Matrix4() }, uMirrorLens: { value: new THREE.Vector2(1, 1) }, uMirrorSize: { value: new THREE.Vector2(1, 1) },
  uMirrorAt: { value: none() }, uMirrorMove: { value: none() },
};
// The four pixels of every 2x2 block start their steps at different places and mirrorBlend() then averages them (kit.material does it), so few steps are enough and nothing looks dotted.
// mirrorShare: how much of the result will be seen (fewer steps for faint mirrors); mirrorGrain: how much view depth one pixel covers here. Both are optional.
// vec4 mirrorAt(place in the world, direction in the world, roughness 0..1): rgb = what is seen there, a = 1 when something was found
export const MIRROR = `
uniform float uMirrorOn,uMirrorSteps;uniform int uMirrorCount;float mirrorShare=1.,mirrorGrain=0.;uniform sampler2D uMirrorMap;uniform highp sampler2D uMirrorZ;uniform mat4 uMirrorView;uniform vec2 uMirrorLens,uMirrorSize;uniform vec3 uMirrorAt[${MOVERS}],uMirrorMove[${MOVERS}];
// average of a 2x2 block; call it outside of any if
vec4 mirrorBlend(vec4 v){vec2 p=mod(floor(gl_FragCoord.xy),2.)-.5;v-=dFdx(v)*p.x;return v-dFdy(v)*p.y;}
vec4 mirrorAt(vec3 P,vec3 R,float rough){
  if(uMirrorOn<.5)return vec4(0.);
  vec3 shift=vec3(0.);for(int i=0;i<uMirrorCount;i++)shift=mix(shift,uMirrorMove[i],smoothstep(3.4,2.2,distance(P,uMirrorAt[i])));P-=shift;
  vec3 o=(uMirrorView*vec4(P,1.)).xyz;float grain=2.5*mirrorGrain;
  vec3 d=(uMirrorView*vec4(R,0.)).xyz;if(o.z>-.3)return vec4(0.);
  float len=600.;bool cut=d.z>0.;if(cut)len=min(len,(-.25-o.z)/d.z);
  vec3 e=o+d*len;vec2 a=o.xy*uMirrorLens/-o.z,ab=e.xy*uMirrorLens/-e.z-a;float ia=-1./o.z,ib=-1./e.z;if(max(abs(a.x),abs(a.y))>1.15)return vec4(0.);
  ab+=vec2(1e-6);vec2 lim=(sign(ab)-a)/ab;float end=clamp(min(lim.x,lim.y),0.,1.),last=0.,t=0.,z=0.,over=0.,before=-o.z;bool hit=false;float pixels=length(ab*.5*uMirrorSize);
  vec2 b=mod(floor(gl_FragCoord.xy),2.);float j=(b.x+2.*abs(b.x-b.y)+.5)*.25; // 1/8, 3/8, 5/8, 7/8 within the block
  float n=ceil(uMirrorSteps*mix(.5,1.,smoothstep(.04,.45,mirrorShare))*mix(1.,.6,max(smoothstep(25.,110.,-o.z),smoothstep(.1,.5,rough))));
  for(float i=0.;i<n;i++){
    float k=(i+.15+.85*j)/n;t=end*k*sqrt(k);z=1./mix(ia,ib,t);
    over=z-textureLod(uMirrorZ,(a+ab*t)*.5+.5,0.).r;
    if(over>.002*z+grain*max(0.,1.-t*pixels/7.)&&over<.3+.03*z+abs(z-before)*1.3){hit=true;break;}
    last=t;before=z;
  }
  vec2 uv;float found=0.;
  if(hit){
    float lo=last,hi=t;for(int i=0;i<4;i++){float m=(lo+hi)*.5;z=1./mix(ia,ib,m);float q=z-textureLod(uMirrorZ,(a+ab*m)*.5+.5,0.).r;if(q>0.){hi=m;over=q;}else lo=m;}
    t=hi;uv=(a+ab*t)*.5+.5;found=1.-smoothstep(.5,1.,over/(.35+.05*z));
  }else{ // nothing in the way: the sky or far mountains, if they are in the picture
    t=end;uv=(a+ab*t)*.5+.5;found=cut||end<1.?0.:smoothstep(90.,200.,textureLod(uMirrorZ,uv,0.).r);
  }
  vec2 rim=min(uv,1.-uv);found*=smoothstep(0.,.09,rim.x)*smoothstep(0.,.09,rim.y);if(found<=0.)return vec4(0.);
  float px=length(ab*t*.5*uMirrorSize)*rough*.7,lod=clamp(log2(1.+px)-.3,0.,6.);
  uv+=(vec2(j,fract(j*2.+.25))-.5)*vec2(.9,1.6)*(px+.6)/uMirrorSize; // the block's four places make a soft blur of one look each
  vec3 c=textureLod(uMirrorMap,uv,lod).rgb;
  return vec4(c,found);
}`;


// ---------- the live cube: the surroundings of the player's kart, one side of the cube every second frame, for lacquer and chrome (racers.js) ----------
export const liveUniforms = { uLive: { value: null }, uLiveOn: { value: 0 } };
const SIDES = [0, 4, 1, 5, 2, 0, 4, 1, 5, 2, 3], SKIP = /fern|flower|bush|rock|paint|crowd|puddle|turbo|glass/; // the underside every second round
export function makeLive(renderer, scene, size = 96) {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(0.4, 700, target); cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); cube.children.forEach(c => c.layers.set(1));
  let n = 0, tagged = 0, rest = false, sphere = new THREE.Sphere(), side = 0;
  // only large things are drawn in it; object.userData.live = true or false decides otherwise
  const tag = skip => { const walk = o => { if (skip.includes(o)) return; const want = o.userData.live ?? (o.isLight || o.isMesh && !SKIP.test(o.name) && (o.isInstancedMesh ? /tree|palm|lamp|far|smoke|tower|house|light|sign/.test(o.name) : (o.geometry.boundingSphere || o.geometry.computeBoundingSphere(), sphere.copy(o.geometry.boundingSphere).radius * o.scale.x > 4))); want ? o.layers.enable(1) : o.layers.disable(1); o.children.forEach(walk); }; scene.children.forEach(walk); };
  return {
    reset() { n = 0; tagged = 0; liveUniforms.uLiveOn.value = 0; },
    step(at, skip) {
      if (n >= 6) { liveUniforms.uLive.value = target.texture; liveUniforms.uLiveOn.value = 1; if (rest = !rest) return; } // one side every second frame
      if (tagged-- <= 0) { tag(skip); tagged = 120; }
      cube.position.set(at.x, at.y + 0.9, at.z); cube.updateMatrixWorld(true);
      const { shadowMap, autoClear } = renderer, shadows = shadowMap.autoUpdate, auto = scene.matrixWorldAutoUpdate, on = mirrorUniforms.uMirrorOn.value; shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = n < 6; mirrorUniforms.uMirrorOn.value = 0; renderer.autoClear = true;
      do { side = n < 6 ? n : SIDES[n % SIDES.length]; target.texture.generateMipmaps = n < 5 ? false : side !== 3; renderer.setRenderTarget(target, side); renderer.render(scene, cube.children[side]); n++; } while (n < 6);
      shadowMap.autoUpdate = shadows; scene.matrixWorldAutoUpdate = auto; mirrorUniforms.uMirrorOn.value = on; renderer.autoClear = autoClear; liveUniforms.uLive.value = target.texture; liveUniforms.uLiveOn.value = 1;
    },
  };
}
