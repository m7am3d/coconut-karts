// The picture after the scene is drawn: contact shading, a little bloom, the long lens, then one pass for tone and grade.
import * as THREE from 'three';

const MAX_BLUR = 5; // lens blur radius at infinity for amount 1, in half-size pixels at 1330 lines

const VERT = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';

// a broken or endless value in one pixel would spread through every later pass
const SAFE = 'vec3 safe(vec3 c){float m=max(c.r,max(c.g,c.b));return m>=0.&&m<200.?c:vec3(isinf(m)||m>=200.?6.:0.);}';

// half-size view depth, taken from the top-left pixel of each 2x2 block
const DEPTH = `
uniform highp sampler2D tDepth;uniform vec2 nearFar;
void main(){
  float d=texelFetch(tDepth,min(ivec2(gl_FragCoord.xy)*2,textureSize(tDepth,0)-1),0).r;
  gl_FragColor=vec4(d>=1.?1e5:nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x)),0.,0.,1.);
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
uniform sampler2D tMap;uniform vec2 texel;
vec4 tap(vec2 uv){vec3 c=min(safe(texture2D(tMap,uv).rgb),vec3(24.));float l=max(c.r,max(c.g,c.b)),k=clamp(l-1.7,0.,1.2);k=max(k*k/2.4,l-2.9);return vec4(c*max(k,0.)/max(l,1e-3),1.)/(1.+l);}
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
uniform sampler2D tMap,tBloom,tLens;uniform highp sampler2D tAO,tDepth;uniform vec2 texel,nearFar;uniform float frame,aspect;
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
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(tMap,0)-1;vec2 uv=gl_FragCoord.xy*texel;
  vec3 c=safe(texelFetch(tMap,p,0).rgb);

  float l=luma(c),m=l/(1.+l),a=squash(p+ivec2(1,0),top),b=squash(p-ivec2(1,0),top),d=squash(p+ivec2(0,1),top),e=squash(p-ivec2(0,1),top);
  float low=min(m,min(min(a,b),min(d,e))),high=max(m,max(max(a,b),max(d,e)));
  if(high-low<.005){ // smooth sky: spread the steps of the compact colour format
    float t=hash(gl_FragCoord.xy+frame*5.3)*6.28318;vec2 o=vec2(cos(t),sin(t))*texel*9.;
    vec3 wide=(texture2D(tMap,uv+o).rgb+texture2D(tMap,uv-o).rgb)*.5;c=mix(c,wide,step(abs(wide-c),c*.025));
  }
  float crisp=clamp(m+(m-(a+b+d+e)*.25)*.45,low,high);
  c*=crisp/(1.-crisp)/max(l,1e-4);

  #ifdef FULL
  float z=nearFar.x*nearFar.y/(nearFar.y-texelFetch(tDepth,p,0).r*(nearFar.y-nearFar.x)),ao=shade(p,z);ao=mix(ao,1.,smoothstep(.5,2.6,l)*.55); // sunlit surfaces keep most of their light
  c*=mix(vec3(ao),vec3(1.),(1.-ao)*c/(c+1.)*.6);            // and light bounces between bright neighbours
  #endif
  #ifdef LENS
  vec4 soft=texture2D(tLens,uv);c=mix(c,soft.rgb,clamp(max(abs(blurAt(z)),soft.a)-.35,0.,1.));
  #endif

  c+=texture2D(tBloom,uv).rgb*.05;
  vec2 v=(uv-.5)*vec2(min(aspect,1.8)/1.8,1.);float r=dot(v,v);c*=1.-.62*r*r-.16*r;

  float g=luma(c);
  c=max(mix(vec3(g),c,1.07),0.);
  c*=mix(vec3(.965,1.,1.055),vec3(1.022,1.,.968),smoothstep(.02,.9,g));

  #ifdef TONE_MAPPING
  c=toneMapping(c);
  #endif
  c=linearToOutputTexel(vec4(c,1.)).rgb;
  vec2 s=gl_FragCoord.xy+vec2(frame*37.,frame*17.);float n=hash(s)+hash(s+71.7)-1.,y=luma(c);
  gl_FragColor=vec4(c+n*(1.+3.2*y*(1.-y))/255.,1.);
}`;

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
  const halfZ = target(THREE.FloatType, THREE.RedFormat, THREE.NearestFilter);
  const aoA = target(THREE.HalfFloatType, THREE.RGFormat, THREE.NearestFilter), aoB = aoA.clone();
  const lensA = target(THREE.HalfFloatType, THREE.RGBAFormat, THREE.LinearFilter), lensB = lensA.clone();
  const bloom = [0, 1, 2, 3].map(() => target(THREE.UnsignedInt101111Type, THREE.RGBFormat, THREE.LinearFilter));

  const hdrTexel = u(new THREE.Vector2()), halfTexel = u(new THREE.Vector2()), full = u(new THREE.Vector2());
  const mat = {
    depth: pass(DEPTH, { tDepth: u(depth), nearFar }),
    ao: pass(AO, { tZ: u(halfZ.texture), full, lens, pixels: u(1) }),
    aoBlur: pass(AO_BLUR, { tAO: u(aoA.texture) }),
    bright: pass(BRIGHT, { tMap: u(hdr.texture), texel: hdrTexel }),
    down: pass(DOWN, { tMap: u(null), texel: u(new THREE.Vector2()) }),
    up: pass(UP, { tMap: u(null), texel: u(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
    lensIn: pass(LENS_IN, { tMap: u(hdr.texture), tAO: u(aoB.texture), texel: hdrTexel, focus: focusAt }),
    lens: pass(LENS, { tMap: u(lensA.texture), texel: halfTexel, reach: u(1) }),
  };
  const finalUniforms = { focus: focusAt, tMap: u(hdr.texture), tBloom: u(bloom[0].texture), tLens: u(lensB.texture), tAO: u(aoB.texture), tDepth: u(depth), texel: hdrTexel, nearFar, frame: u(0), aspect: u(1) };
  const final = [{}, { FULL: 1 }, { FULL: 1, LENS: 1 }].map(defines => pass(FINAL, finalUniforms, { defines, toneMapped: true }));

  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quadScene, quadCam); };
  const step = (material, from, to) => { material.uniforms.tMap.value = from.texture; material.uniforms.texel.value.set(1 / from.width, 1 / from.height); draw(material, to); };
  let quality = 2, blur = 0;

  function effects() {
    draw(mat.bright, bloom[0]);
    for (let i = 1; i < bloom.length; i++) step(mat.down, bloom[i - 1], bloom[i]);
    for (let i = bloom.length - 1; i > 0; i--) step(mat.up, bloom[i], bloom[i - 1]);
    if (quality < 2) return final[0];
    const tan = 1 / camera.projectionMatrix.elements[5];
    nearFar.value.set(camera.near, camera.far); lens.value.set(tan * camera.aspect, tan); mat.ao.uniforms.pixels.value = halfZ.height / (2 * tan);
    draw(mat.depth, halfZ); draw(mat.ao, aoA); draw(mat.aoBlur, aoB);
    if (blur < 0.02) return final[1];
    focusAt.value.y = mat.lens.uniforms.reach.value = blur * MAX_BLUR * hdr.height / 1330;
    draw(mat.lensIn, lensA); draw(mat.lens, lensB);
    return final[2];
  }

  return {
    render() {
      const { info, autoClear } = renderer, auto = info.autoReset;
      info.autoReset = false; info.reset(); // so renderer.info covers the whole frame
      if (quality === 0) { renderer.setRenderTarget(null); renderer.render(scene, camera); info.autoReset = auto; return; }
      hdr.resolveDepthBuffer = quality === 2;
      renderer.setRenderTarget(hdr); renderer.render(scene, camera);
      renderer.autoClear = false;
      const last = effects();
      finalUniforms.frame.value = (finalUniforms.frame.value + 1) % 61;
      draw(last, null);
      renderer.autoClear = autoClear; info.autoReset = auto;
    },
    setSize(w, h, pixelRatio = 1) {
      const W = Math.max(1, Math.floor(w * pixelRatio)), H = Math.max(1, Math.floor(h * pixelRatio)), hw = Math.ceil(W / 2), hh = Math.ceil(H / 2);
      hdr.setSize(W, H); for (const t of [halfZ, aoA, aoB, lensA, lensB]) t.setSize(hw, hh);
      bloom.forEach((t, i) => t.setSize(Math.ceil(W / (4 << i)), Math.ceil(H / (4 << i))));
      hdrTexel.value.set(1 / W, 1 / H); halfTexel.value.set(1 / hw, 1 / hh); full.value.set(W, H); finalUniforms.aspect.value = W / H;
    },
    setQuality(q) { quality = q; },
    focus({ distance = 10, amount = 0 }) { focusAt.value.x = distance; blur = Math.min(1, Math.max(0, amount)); },
  };
}
