// Everything that flies, glows, drips or is left on the road: dust, snow, spray, sparks, flames, tyre marks, weather, fireworks.
// A particle is written once, when it is born; the graphics card works out where it is from then on. So the processor only pays for births.
import * as THREE from 'three';
import * as W from './world.js';
import { makePlanks } from './things.js';

const { sin, cos, PI, min, max, abs, floor, random, hypot, exp } = Math, TAU = PI * 2;
const clamp = (v, a, b) => min(b, max(a, v)), rand = (a, b) => a + random() * (b - a), some = r => floor(r + random()); // some(2.3): 2, sometimes 3
const lin = h => new THREE.Color(h).toArray(), FLOATS = 20;

// kinds of small things
const SPARK = 0, GLOW = 1, GLINT = 2, AIR = 3, RING = 4, RIPPLE = 5, DROP = 6, BLADE = 7, SHARD = 8, PAPER = 9, CLUMP = 10, LEAF = 11, STAR = 12, POOL = 13, GULL = 14;
// kinds of puffs
const SMOKE = 0, SNOW = 1, MIST = 2;

/* ---------- shaders ---------- */
const APART = `// nothing hides the player's own kart: what is between it and the camera turns thin (1 = as it is)
float apart(vec3 p,float wide){vec3 a=mine-cameraPosition,b=p-cameraPosition;float l=length(a),k=dot(a,b)/l;return mix(1.,smoothstep(.55*wide,1.5*wide,length(b-a*(k/l))),smoothstep(1.4,.3,k-l)*.97);}
`;
const HEAD = `
uniform float now,px,day,shadeOn;uniform vec3 wind,camV,sunDir,sunCol,skyCol,groundCol,glowA,glowB,mine;uniform mat4 shadeM;uniform highp sampler2DShadow tShade;
attribute vec4 i0,i1,i2,i3,i4; // place+birth, speed+life, size grow gravity drag, colour+strength, ground height and slopes + kind.seed. Flat ones: their upward direction instead of a speed, and a ring's speed instead of the ground
float h1(float n){return fract(sin(n*91.345)*47453.5453);}
float sunAt(vec3 p){if(shadeOn<.5)return 1.;vec4 c=shadeM*vec4(p,1.);if(any(lessThan(c.xyz,vec3(.001)))||any(greaterThan(c.xyz,vec3(.999))))return 1.;return texture(tShade,vec3(c.xy,c.z-.002));}
// where it is by now: thrown, pulled down, slowed by the air and then carried by the wind
vec3 fly(float t,out vec3 v){float d=max(i2.w,.12),e=exp(-d*t),s=(1.-e)/d;vec3 u=vec3(i1.x,i1.y+i2.z/d,i1.z);v=u*e;v.y-=i2.z/d;vec3 p=i0.xyz+u*s;p.y-=i2.z/d*t;return p+wind*(t-s);}
${APART}float ground(vec2 p){return i4.x+dot(i4.yz,p-i0.xz);}
`;
const TONE = 'gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

const PUFF_V = HEAD + `
uniform vec3 fogColor;uniform float fogNear,fogFar;varying vec2 q;varying vec4 tint;varying vec3 vLight,vDir;varying vec4 vMore;varying float vUp,vFog;varying vec3 vP;
void main(){
  float t=now-i0.w,k=t/i1.w;if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float kind=floor(i4.w),seed=fract(i4.w);vec3 v,p=fly(t,v);float s=i2.x+i2.y*(1.-exp(-3.2*k))*1.04,g=ground(p.xz);p.y=max(p.y,g+s*.28);
  vec4 c=viewMatrix*vec4(p,1.);vec3 rel=mat3(viewMatrix)*(v-camV*.75);vec2 a=rel.xy-c.xy/min(c.z,-.5)*rel.z;float l=length(a),st=1.+min(l*.045,kind>1.5?1.1:.45)*(1.-k);a=l>.01?a/l:vec2(1.,0.);
  q=position.xy*2.;vec2 o=(a*q.x*st+vec2(-a.y,a.x)*q.y)*s;vec3 wp=p+vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*o.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*o.y;
  vUp=(wp.y-ground(wp.xz))/(s*.55+.04);c.xy+=o;gl_Position=projectionMatrix*c;
  vDir=vec3(o/s,0.);tint=i3;tint.a*=min(1.,t*14.+.25)*smoothstep(1.5,3.4,-c.z);vP=wp;if(tint.a<.003){gl_Position=vec4(2.,2.,2.,1.);return;}
  vMore=vec4(kind,seed*37.,k,0.);float sh=sunAt(p+vec3(0.,s*.3,0.));vLight=sunCol*sh;vMore.w=sh;
  vLight+=mix(glowA,glowB,.5+.5*sin(p.x*.13+p.z*.09+seed))*.35;vFog=smoothstep(fogNear,fogFar,-c.z);
}`;
const PUFF_F = `
uniform sampler2D tNoise;uniform vec3 sunDir,skyCol,groundCol,fogColor,mine;varying vec2 q;varying vec4 tint;varying vec3 vLight,vDir,vP;varying vec4 vMore;varying float vUp,vFog;
${APART}
void main(){
  float r=dot(q,q);if(r>=1.)discard;float k=vMore.z,kind=vMore.x;vec2 u=q*(kind>1.5?.34:.2);float a=vMore.y;u=mat2(cos(a),sin(a),-sin(a),cos(a))*u+vec2(a*.37,a*.61+k*.06);
  vec4 n=texture2D(tNoise,u);float body=(1.-r)*(.35+1.25*n.r),low=mix(.1,.62,k*k);
  float f=smoothstep(low,low+(kind>1.5?.55:.42),body)*(1.-smoothstep(.55,1.,k))*tint.a*smoothstep(0.,1.,vUp);if(f<.004)discard;f*=apart(vP,.95);
  vec3 N=normalize(vec3(vDir.xy*1.15+(n.gb-.5)*(kind>.5&&kind<1.5?2.2:1.7),sqrt(1.-r)+.2)),L=mat3(viewMatrix)*sunDir;float up=dot(N,viewMatrix[1].xyz);
  float d=max(dot(N,L)*.62+.38,0.),through=pow(max(-L.z,0.),3.)*(1.-f)*(kind>.5?1.1:.5);
  vec3 c=tint.rgb*(vLight*(d+through)+mix(groundCol,skyCol,up*.5+.5)*(.72+.4*n.r));if(kind>1.5)c+=vLight*pow(max(dot(N,normalize(L+vec3(0.,0.,1.))),0.),18.)*.25;
  c=mix(c,fogColor,vFog);${TONE}gl_FragColor=vec4(gl_FragColor.rgb*f,f);
}`;

const SMALL_V = HEAD + `
uniform vec3 fogColor;uniform float fogNear,fogFar;varying vec2 q;varying vec4 tint;varying vec3 vN;varying vec4 vMore;flat varying int vKind;varying float vSun,vFog,vCover;
vec3 turn(vec3 v,vec3 a,float g){return v*cos(g)+cross(a,v)*sin(g)+a*dot(a,v)*(1.-cos(g));}
void main(){
  float t=now-i0.w,k=t/i1.w;if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  int kind=int(floor(i4.w));float seed=fract(i4.w)*977.,s=i2.x+i2.y*(kind==${RING}||kind==${RIPPLE}?1.-(1.-k)*(1.-k):k);q=position.xy*2.;tint=i3;if(kind<${RIPPLE})tint.rgb*=1.-.42*day;if(kind==${STAR})tint.rgb*=1.-.7*day;vKind=kind;vMore=vec4(k,seed,1.,0.);vN=vec3(0.,1.,0.);vCover=0.;vSun=1.;vec4 c;
  if(kind==${RING}||kind==${RIPPLE}||kind==${POOL}||kind==${GULL}){ // flat in the plane across its 'speed'
    vec3 n=normalize(i1.xyz),a=normalize(cross(n,abs(n.y)>.7?vec3(cos(i2.z),0.,sin(i2.z)):vec3(0.,1.,0.))),b=cross(n,a);vec3 p=i0.xyz+(kind==${RING}?i4.xyz*t:vec3(0.))+(a*q.x+b*q.y)*s;c=viewMatrix*vec4(p,1.);if(n.y>.7)c.xyz*=.993;vMore.z=s;if(kind==${RING}&&n.y<.7)tint.a*=apart(p,1.);vCover=kind==${RIPPLE}?.25:kind==${GULL}?1.:day*.35;
  }else{
    vec3 v,p=fly(t,v);float g=ground(p.xz)+.02;bool down=p.y<g,tumble=kind==${BLADE}||kind==${SHARD}||kind==${PAPER}||kind==${LEAF};
    if(kind==${GLOW}||kind==${GLINT}||kind==${AIR})down=false;if(down){if(tumble)p.y=g;else{float d=g-p.y;p.y=g+d*.4*exp(-d*1.1);v.y=abs(v.y)*.4;}}
    c=viewMatrix*vec4(p,1.);float z=max(-c.z,.1),least=z*px*1.3;
    if(tumble){
      vec3 ax=normalize(vec3(h1(seed)-.5,h1(seed+1.)-.5,h1(seed+2.)-.5)+.001);float an=seed+t*(4.+9.*h1(seed+3.))*(kind==${LEAF}?.35:1.),w=kind==${BLADE}?.22:kind==${SHARD}?.6:kind==${LEAF}?.5:.66;vec3 a=turn(vec3(1.,0.,0.),ax,an),b=turn(vec3(0.,0.,1.),ax,an);
      if(down){a=vec3(cos(seed),0.,sin(seed));b=vec3(-a.z,0.,a.x);}s=max(s,least);p+=(a*q.x+b*q.y*w)*s;c=viewMatrix*vec4(p,1.);vN=cross(b,a);if(dot(vN,cameraPosition-p)<0.)vN=-vN;vSun=sunAt(p);
    }else{
      bool lit=kind==${DROP}||kind==${CLUMP};if(lit)vSun=sunAt(p);
      if(kind==${SPARK}||kind==${DROP}||kind==${AIR}||kind==${STAR}){ // a line from where it was to where it is, as the camera sees it
        vec3 rel=mat3(viewMatrix)*(v-camV*.8),tail;float w=max(s,least);tint.a*=mix(1.,s/w,.7);
        if(kind==${AIR})tail=c.xyz-normalize(rel)*i2.y*min(1.,t*9.);else tail=c.xyz-rel*(kind==${DROP}?.016:kind==${STAR}?.05:.034);
        if(kind==${AIR})w=max(i2.x,least);if(tail.z>-.3||c.z>-.3){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec2 d=c.xy/-c.z-tail.xy/-tail.z;float l=length(d);d=l>1e-5?d/l:vec2(0.,1.);vec3 at=mix(tail,c.xyz,q.x*.5+.5);at.xy+=vec2(-d.y,d.x)*q.y*w+d*q.x*w;c=vec4(at,1.);vMore.z=1.+l*z/w;vMore.w=1.;
      }else{float a=kind==${GLINT}?seed+t*1.5:0.;vec2 o=mat2(cos(a),sin(a),-sin(a),cos(a))*q;s=max(s,least);c.xy+=o*s;if(kind==${CLUMP})vN=vec3(0.);if(kind==${GLOW})c.z+=min(s*.6,z*.3);}
      if(!lit)vCover=day*(kind==${STAR}?1.:kind==${SPARK}?.5:kind==${GLINT}?.5:.0);
    }
    tint.a*=smoothstep(.35,1.3,-c.z);if(kind==${GLOW}||kind==${GLINT})tint.a*=apart(p,.7);
  }
  gl_Position=projectionMatrix*c;vFog=smoothstep(fogNear,fogFar,-c.z);
}`;
const SMALL_F = `
uniform vec3 sunDir,sunCol,skyCol,groundCol,fogColor,glowA,glowB;uniform float now;varying vec2 q;varying vec4 tint;varying vec3 vN;varying vec4 vMore;flat varying int vKind;varying float vSun,vFog,vCover;
void main(){
  int K=vKind;float r=length(q),k=vMore.x,a=0.,cover=1.;vec3 c=tint.rgb;bool lit=false;vec3 N=vN;
  if(K==${SPARK}||K==${STAR}){float l=vMore.z,x=q.x*(l+1.),e=max(abs(x)-l,0.);float d=length(vec2(e,q.y));a=smoothstep(1.,.15,d)*mix(.12,1.,smoothstep(-1.,.9,q.x));float hot=smoothstep(.55,0.,d)*smoothstep(-.2,.9,q.x);c=mix(c,vec3(dot(c,vec3(.22)))+c,hot*(1.-k)*.8*(K==${STAR}?1.-vCover:1.));a*=K==${STAR}?(1.-k*k)*(k>.5?.55+.45*sin(now*38.+vMore.y):1.):1.-k*k;cover=vCover;}
  else if(K==${GLOW}){a=pow(max(1.-r,0.),2.2)*(1.-k);cover=0.;}
  else if(K==${GLINT}){vec2 p=abs(q);a=max(exp(-p.x*16.)*(1.-p.y),exp(-p.y*16.)*(1.-p.x))+pow(max(1.-r*2.,0.),2.);a*=sin(min(k*1.15,1.)*3.1416);cover=vCover*min(a,1.);}
  else if(K==${AIR}){a=(1.-q.y*q.y)*smoothstep(-1.,-.2,q.x)*smoothstep(1.,.5,q.x)*sin(k*3.1416);cover=.35;}
  else if(K==${RING}){float w=mix(.13,.04,k);a=smoothstep(1.,1.-w*.4,r)*smoothstep(1.-w*2.2,1.-w*.4,r)*(1.-k)*(1.-k);cover=vCover;}
  else if(K==${RIPPLE}){float w=.18;a=max(smoothstep(w,0.,abs(r-.82)),.6*smoothstep(w,0.,abs(r-.45))*step(.2,k))*(1.-k);c=c*(sunCol*.4+skyCol+(glowA+glowB)*.35)*(.75+.5*q.y);cover=vCover;}
  else if(K==${POOL}){a=pow(max(1.-r,0.),1.7);cover=0.;}
  else if(K==${GULL}){vec2 p=vec2(abs(q.x),q.y);float wing=smoothstep(.13,.0,abs(p.y-.16*sin(p.x*3.4)+.05)-.17*(1.-p.x)+.02),body=smoothstep(.12,.0,length(p*vec2(3.2,1.15))-.42);a=max(wing*step(p.x,1.),body);c=vec3(0.);}
  else{lit=true;
    if(K==${DROP}){float l=vMore.z,x=q.x*(l+1.),e=max(abs(x)-l,0.),d=length(vec2(e,q.y));a=smoothstep(1.,.3,d)*mix(.25,1.,smoothstep(-1.,.6,q.x))*(1.-k*k)*.75;N=normalize(vec3(0.,q.y+.35,.5));c*=.8+1.5*smoothstep(.25,.6,q.y)*smoothstep(1.,.7,q.y);}
    else if(K==${CLUMP}){float an=atan(q.y,q.x)+vMore.y;a=smoothstep(1.,.82,r*(1.05+.13*sin(an*3.)+.09*sin(an*5.+1.)))*smoothstep(1.,.75,k);vec3 V=vec3(q,sqrt(max(0.,1.-r*r)));N=(vec4(V,0.)*viewMatrix).xyz;}
    else if(K==${BLADE}){a=step(abs(q.y),1.-q.x*q.x*.9)*smoothstep(1.,.8,k);c*=.8+.4*q.x;}
    else if(K==${SHARD}){float an=atan(q.y,q.x);a=smoothstep(1.,.93,r*(1.12+.18*sin(an*2.+vMore.y)+.12*sin(an*3.)))*smoothstep(1.,.7,k)*.85;}
    else if(K==${LEAF}){a=step(abs(q.y),1.-q.x*q.x)*smoothstep(1.,.93,k)*smoothstep(0.,.06,k);c*=.75+.35*smoothstep(.0,.16,abs(q.y));}
    else a=step(max(abs(q.x),abs(q.y)),.98)*smoothstep(1.,.92,k);}
  a*=tint.a;if(lit)a=min(a,1.);if(a<.004)discard;
  if(lit){float d=abs(dot(normalize(N),sunDir));if(K==${CLUMP}||K==${DROP})d=max(dot(normalize(N),sunDir)*.7+.3,0.);vec3 alb=c;c=alb*(sunCol*d*vSun+mix(groundCol,skyCol,N.y*.5+.5)+mix(glowA,glowB,fract(vMore.y*.37))*.5);
    if(K==${SHARD}||K==${PAPER})c+=(sunCol+glowA*.6)*vSun*pow(d,14.)*(K==${SHARD}?2.2:.7);c=mix(c,fogColor,vFog);}
  else{a*=1.-vFog*.8;}
  ${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,min(1.,a)*cover);
}`;

// tyre marks darken or lighten the road that is there, so they fit any light and any shadow
const MARK_V = `uniform float now;attribute vec4 m0,m1,m2,m3;varying vec2 q;varying float vA;flat varying int vK;varying float vL;
void main(){float t=now-m0.w,k=floor(m1.w),life=k==1.?34.:k==3.?1.7:18.,f=1.-smoothstep(.45,1.,t/life);bool end=position.x>0.;q=vec2(position.x*2.,position.y*2.);vA=(end?m3.w:m2.w)*f;if(t<0.||t>life||m2.w+m3.w<.01){gl_Position=vec4(2.,2.,2.,1.);return;}
vec3 p=end?m1.xyz+m3.xyz*q.y:m0.xyz+m2.xyz*q.y;vL=fract(m1.w)*400.+(end?distance(m0.xyz,m1.xyz):0.);vK=int(k);vec4 c=viewMatrix*vec4(p,1.);vA*=1.-smoothstep(60.,130.,-c.z);c.xyz*=.9945;gl_Position=projectionMatrix*c;}`;
const MARK_F = `uniform sampler2D tNoise;varying vec2 q;varying float vA;flat varying int vK;varying float vL;
void main(){float x=abs(q.y),n=texture2D(tNoise,vec2(q.y*.16,vL*.21)).r,edge=smoothstep(1.,.72,x);vec3 c;float a=vA;
if(vK==0){float rib=.72+.28*smoothstep(.1,.3,abs(fract(q.y*2.+.5)-.5));c=vec3(.3,.25,.22);a*=edge*rib*(.55+.75*n);}
else if(vK==1){float wall=smoothstep(.62,.8,x)*smoothstep(1.,.86,x),bed=smoothstep(.8,.6,x),tread=.8+.2*step(.5,fract(vL*5.+x*.8));c=mix(vec3(.55,.68,.9)*tread,vec3(1.14,1.13,1.1),wall);a*=max(bed*(.6+.5*n),wall);}
else if(vK==2){float s=texture2D(tNoise,vec2(q.y*.9,vL*.012)).r;c=vec3(1.7,1.75,1.8);a*=edge*smoothstep(.5,.66,s);}
else{c=vec3(.62,.66,.74);a*=edge*(.6+.5*n);}
gl_FragColor=vec4(mix(vec3(1.),c,clamp(a,0.,1.)),1.);}`;

// the flame: soft round shells seen through each other
const FLAME_V = `uniform float now;attribute vec4 f0,f1,f2;varying float u,vFace,vA;varying vec3 vC;varying vec2 vS;
void main(){u=position.z;vec3 d=normalize(f1.xyz),a=normalize(cross(d,vec3(0.,1.,.01))),b=cross(a,d);float s=f2.w,t=now*13.+s*7.,an=atan(position.y,position.x);
float r=f1.w*(.5+1.7*u*exp(-2.1*u))*pow(max(1.-u,0.),.55)*1.25;r*=1.+.16*sin(an*3.+t*1.7-u*9.)+.12*sin(an*2.-t*2.3-u*14.);
vec3 n=a*position.x+b*position.y,p=f0.xyz+d*f0.w*u*(1.+.1*sin(t*1.9)+.07*sin(t*3.1))+n*r+(a*sin(t-u*6.)+b*cos(t*1.3-u*5.))*u*u*.05;p.y+=u*u*f0.w*.07;
vec4 c=viewMatrix*vec4(p,1.);vFace=abs(dot(normalize(cameraPosition-p),normalize(n+d*(u-.35)*.8)));vC=f2.rgb;vA=smoothstep(.6,1.6,-c.z);vS=vec2(an*.32,u*.9-now*3.1+s);gl_Position=projectionMatrix*c;}`;
const FLAME_F = `uniform sampler2D tNoise;varying float u,vFace,vA;varying vec3 vC;varying vec2 vS;
void main(){float n=texture2D(tNoise,vS*vec2(.5,.35)).r,e=clamp(vFace,0.,1.),a=pow(e,1.5)*smoothstep(1.,.25,u+(n-.5)*.9)*vA;vec3 hot=vec3(2.6,2.3,1.7),c=mix(hot,vC*3.,smoothstep(.0,.2,u+(.7-e)*.4+(n-.5)*.2));c=mix(c,vC*vec3(1.6,.7,.5),smoothstep(.45,1.,u));
if(a<.01)discard;${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a*.6,a*.45);}`;

// snow, rain and pollen fill a box that goes along with the camera
const SKY_V = `uniform float now,px,fall,amount,shut,look;uniform vec3 wind,camV,mid;uniform vec2 box,size;attribute vec4 r;varying vec2 q;varying float vA,vR;
void main(){bool near=r.w<.4;float B=near?box.x:box.y,h=fract(r.w*57.3);vec3 v=wind+vec3(0.,-fall*(.8+.4*h),0.);
vec3 p=mid+(fract(r.xyz+(v*now-mid)/B)-.5)*B;if(look<1.5)p+=vec3(sin(now*1.3+r.x*40.),.3*sin(now*1.9+r.z*30.),cos(now*1.1+r.y*50.))*(look<.5?.22:.5);
vec4 c=viewMatrix*vec4(p,1.);float z=-c.z,s=mix(size.x,size.y,h)*(near?1.:look<.5?1.7:1.3),w=max(s,z*px*1.1);q=position.xy*2.;vR=h;
vA=amount*mix(1.,s/w,.75)*smoothstep(.5,1.6,z)*(1.-smoothstep(B*.36,B*.5,max(abs(p.x-mid.x),abs(p.z-mid.z))));if(vA<.01||z<.4){gl_Position=vec4(2.,2.,2.,1.);return;}
vec3 rel=mat3(viewMatrix)*(v-camV)*shut,tail=c.xyz-rel;if(tail.z>-.35)tail=mix(c.xyz,tail,(c.z+.35)/(c.z-tail.z));vec2 d=c.xy/z-tail.xy/-tail.z;float l=length(d);d=l>1e-6?d/l:vec2(0.,1.);vA*=mix(1.,.55,smoothstep(0.,14.,l*z/w));
vec3 at=mix(tail,c.xyz,q.x*.5+.5);at.xy+=vec2(-d.y,d.x)*q.y*w+d*q.x*w;if(look>1.5&&look<2.5)vA*=.4+.6*pow(.5+.5*sin(now*2.+r.x*90.),3.);gl_Position=projectionMatrix*vec4(at,1.);}`;
const SKY_F = `uniform vec3 tone,tone2;uniform float look;varying vec2 q;varying float vA,vR;
void main(){float a=(1.-q.y*q.y)*(1.-q.x*q.x*q.x*q.x);a*=a*vA;if(look>.5&&look<1.5)a*=.6+.4*q.x;if(a<.004)discard;vec3 c=mix(tone,tone2,step(.6,vR)*look*.5);${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,a*(look<.5?.9:.35));}`;

// lines of wind at the edge of the picture
const RUSH_V = `uniform float now,amount,aspect;attribute vec2 r;varying vec2 q;varying float vA;
void main(){q=position.xy*2.;float a=r.x*6.28318,k=fract(now*(1.3+r.y)+r.y*17.),d=mix(.78,1.7,k)+(q.x*.5+.5)*.34*(.6+r.y);vec2 u=vec2(cos(a),sin(a)),p=u*d+vec2(-u.y,u.x)*q.y*(.0025+.006*r.y)*d;p.x*=mix(1.,1./aspect*1.78,.5);vA=amount*sin(k*3.1416)*(.35+.65*r.y)*smoothstep(.0,.35,abs(u.x)+max(u.y,0.));gl_Position=vec4(p,0.,1.);}`;
const RUSH_F = `varying vec2 q;varying float vA;void main(){float a=(1.-q.y*q.y)*(1.-q.x*q.x)*vA;vec3 c=vec3(1.05,1.12,1.2);${TONE}gl_FragColor=vec4(gl_FragColor.rgb*a,a*.6);}`;

function noise() { // a tile of soft lumps: r = how thick, g b = which way it leans
  const n = 128, H = new Float32Array(n * n), d = new Uint8Array(n * n * 4); let r = 11; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, S = t => t * t * (3 - 2 * t);
  for (const [o, a] of [[4, 0.42], [8, 0.29], [16, 0.18], [32, 0.11]]) { const g = Float32Array.from({ length: o * o }, rnd); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * o, v = y / n * o, i = floor(u), j = floor(v), s = S(u - i), t = S(v - j), e = (a, b) => g[(b % o) * o + a % o]; H[y * n + x] += a * ((e(i, j) * (1 - s) + e(i + 1, j) * s) * (1 - t) + (e(i, j + 1) * (1 - s) + e(i + 1, j + 1) * s) * t); } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x, h = H[k], to = v => clamp(v, 0, 1) * 255; d[k * 4] = to((h - 0.5) * 2 + 0.5); d[k * 4 + 1] = to((H[y * n + (x + n - 1) % n] - H[y * n + (x + 1) % n]) * 3.4 + 0.5); d[k * 4 + 2] = to((H[((y + n - 1) % n) * n + x] - H[((y + 1) % n) * n + x]) * 3.4 + 0.5); d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/* ---------- colours (linear light) ---------- */
const WHITE = [1, 1, 1], BLUE = [0.08, 1.35, 6.4], ORANGE = [6.6, 1.55, 0.08], VIOLET = [5.4, 0.35, 5.4], STAGE = [[4.6, 3.6, 1.6], BLUE, ORANGE, VIOLET], GOLD = [5.4, 3.1, 0.45], CYAN = [0.12, 3, 5], HOT = [5.6, 2.8, 0.7], PALE = [3, 3.2, 3.4], AIRY = [1.1, 1.25, 1.4];
const RAINBOW = [[5.5, 0.7, 0.7], [5.4, 2, 0.3], [4.8, 3.6, 0.4], [0.8, 4.4, 0.8], [0.4, 2.6, 5.4], [2.8, 0.9, 5.4], [5.2, 0.8, 3.4]];
const PAPERS = [0xff3d5a, 0xffb70a, 0x23c4e8, 0x5ad13a, 0xb65cf2, 0xff7ac0, 0xfff3d6].map(lin), JUICE = lin(0xffa31a), HUSK = lin(0x8a5526), LEAVES = [0x5fae2e, 0x8cc63f, 0x3c8f2a, 0xd9b23c].map(lin), PINE = lin(0xffb81c);
const SMOKES = [0xf5f1ea, 0xffd9a0, 0xff9db0, 0xa6e3ff, 0xcfffb0].map(lin);
// what each ground gives off. c: puff colour; roll, slip: puffs a second for one wheel, driving fast and sliding; a: how thick; grow, life, up; bits: kind, colours, a second
const GROUND = {
  dirt: { puff: SMOKE, c: lin(0xecc793), roll: 24, slip: 52, a: 0.52, size: 0.26, grow: 1.05, life: 0.85, up: 0.9, bit: CLUMP, bits: [0xb98552, 0xd3a469].map(lin), many: 9, big: 0.035, mark: 0, track: 0.26 },
  grass: { puff: SMOKE, c: lin(0xcfc48a), roll: 24, slip: 34, a: 0.45, size: 0.24, grow: 0.8, life: 0.7, up: 1, bit: BLADE, bits: LEAVES, many: 34, big: 0.1, mark: 0, track: 0.42 },
  snow: { puff: SNOW, c: lin(0xf3f7ff), roll: 22, slip: 46, a: 0.6, size: 0.17, grow: 0.85, life: 0.75, up: 1.3, bit: CLUMP, bits: [0xffffff, 0xeaf2ff].map(lin), many: 16, big: 0.045, mark: 1, track: 0.7 },
  powder: { puff: SNOW, c: lin(0xf8fbff), roll: 42, slip: 52, a: 0.75, size: 0.26, grow: 1.35, life: 0.95, up: 2.3, bit: CLUMP, bits: [0xffffff, 0xeaf2ff].map(lin), many: 34, big: 0.06, mark: 1, track: 1 },
  ice: { puff: SNOW, c: lin(0xe6f4ff), roll: 3, slip: 22, a: 0.34, size: 0.12, grow: 0.6, life: 0.5, up: 0.7, bit: SHARD, bits: [0xe8f8ff, 0xbfe6ff].map(lin), many: 34, big: 0.045, mark: 2, track: 0 },
  stone: { puff: SMOKE, c: lin(0xcfc4ae), roll: 5, slip: 40, a: 0.4, size: 0.2, grow: 1.1, life: 0.8, up: 0.8, bit: CLUMP, bits: [0x9a907c, 0xb8ad97].map(lin), many: 4, big: 0.025, mark: 0, track: 0 },
  wood: { puff: SMOKE, c: lin(0xd8c4a0), roll: 3, slip: 36, a: 0.4, size: 0.2, grow: 1, life: 0.7, up: 0.8, bit: BLADE, bits: [0xd9a860, 0xb5813c].map(lin), many: 4, big: 0.05, mark: 0, track: 0 },
  tarmac: { puff: SMOKE, c: lin(0xdadde6), roll: 0, slip: 44, a: 0.42, size: 0.22, grow: 1.3, life: 0.95, up: 0.7, bit: CLUMP, bits: [0x33343c, 0x55565e].map(lin), many: 0, big: 0.02, mark: 0, track: 0 },
  metal: { puff: SMOKE, c: lin(0xd4dae8), roll: 0, slip: 34, a: 0.36, size: 0.2, grow: 1.1, life: 0.8, up: 0.7, bit: CLUMP, bits: [0x55565e].map(lin), many: 0, big: 0.02, mark: 0, track: 0 },
  kerb: { puff: SMOKE, c: lin(0xbfc2cc), roll: 7, slip: 20, a: 0.34, size: 0.2, grow: 0.9, life: 0.6, up: 1, bit: CLUMP, bits: [0x77787f, 0x9a9ba3].map(lin), many: 8, big: 0.03, mark: 0, track: 0 },
  water: { puff: MIST, c: lin(0xeef7ff), roll: 40, slip: 40, a: 0.5, size: 0.22, grow: 1.1, life: 0.55, up: 3, bit: DROP, bits: [0xe6f6ff, 0xc4e6f6].map(lin), many: 80, big: 0.035, mark: 0, track: 0 },
};
const SPRAY = lin(0xdfe8f6), WETDROP = lin(0xd2e2f6);
const SKIES = {
  island: { count: 110, look: 2, fall: 0.12, wind: [1.4, 0, 0.6], box: [16, 46], size: [0.012, 0.022], long: 0.004, tone: [2.2, 1.9, 1], tone2: [1.6, 2, 1.1], day: 1, amount: 0.75, glow: 0 },
  frost: { count: 1800, look: 0, fall: 1.5, wind: [2.1, 0, 0.9], box: [15, 56], size: [0.014, 0.034], long: 0.01, tone: [1.15, 1.2, 1.32], tone2: [1.15, 1.2, 1.32], day: 0.85, amount: 0.8, glow: 0 },
  neon: { count: 1700, look: 1, fall: 13, wind: [1.6, 0, 0.7], box: [13, 44], size: [0.0045, 0.008], long: 0.03, tone: [0.5, 0.66, 1.05], tone2: [0.95, 0.5, 1.1], day: 0, amount: 0.62, glow: 1 },
};

export function makeEffects({ scene, camera, renderer, calm = false }) {
  const U = v => ({ value: v }), quad = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], face = [0, 1, 2, 0, 2, 3], v3 = () => new THREE.Vector3();
  const u = { now: U(0), px: U(0.001), day: U(1), shadeOn: U(0), wind: U(v3()), camV: U(v3()), sunDir: U(v3()), sunCol: U(v3()), skyCol: U(v3()), groundCol: U(v3()), mine: U(new THREE.Vector3(0, -999, 0)), glowA: U(v3()), glowB: U(v3()), shadeM: U(new THREE.Matrix4()), tShade: U(null), tNoise: U(noise()), fogColor: U(new THREE.Color()), fogNear: U(100), fogFar: U(900) };
  const look = (vertexShader, fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, ...extra });
  const meshes = []; function mesh(g, m, order) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.visible = false; o.matrixAutoUpdate = false; scene.add(o); meshes.push(o); return o; }
  const quads = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3)); g.setIndex(face); return g; };

  let now = 0, map = '', sky = SKIES.island;

  /* ---------- pools ---------- */
  class Pool { // a ring of particles in one buffer: the newest takes the place of the oldest
    constructor(n, m, order, floats = FLOATS, name = 'i') { const g = quads(); this.n = n; this.f = floats; this.d = new Float32Array(n * floats); this.b = new THREE.InstancedInterleavedBuffer(this.d, floats); this.b.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < floats / 4; i++) g.setAttribute(name + i, new THREE.InterleavedBufferAttribute(this.b, 4, i * 4)); this.g = g; this.o = mesh(g, m, order); this.wipe(); }
    wipe() { this.i = this.from = this.most = 0; this.fresh = 0; this.till = -1; this.d.fill(0); g0(this); }
    next(life) { const at = this.i * this.f; if (++this.i > this.most) this.most = this.i; if (this.i === this.n) this.i = 0; if (this.fresh < this.n) this.fresh++; if (now + life > this.till) this.till = now + life; return at; }
    send() { this.o.visible = now < this.till; if (!this.fresh) return; const f = this.f, from = this.from, n = this.fresh; if (from + n > this.n || n > this.n * 0.6) this.b.addUpdateRange(0, this.n * f); else this.b.addUpdateRange(from * f, n * f); this.b.needsUpdate = true; this.g.instanceCount = this.most; this.from = this.i; this.fresh = 0; }
  }
  function g0(p) { p.b.addUpdateRange(0, p.n * p.f); p.b.needsUpdate = true; p.g.instanceCount = 0; }
  // late: born this long ago (spreads a stream along the way since the last frame)
  function put(P, kind, x, y, z, vx, vy, vz, life, size, grow, grav, drag, c, a, h, sx, sz, late = 0) {
    const i = P.next(life), d = P.d; d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = now - late; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life; d[i + 8] = size; d[i + 9] = grow; d[i + 10] = grav; d[i + 11] = drag;
    d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = a; d[i + 16] = h; d[i + 17] = sx; d[i + 18] = sz; d[i + 19] = kind + random() * 0.99;
  }
  const smallLook = look(SMALL_V, SMALL_F, u, { side: THREE.DoubleSide });
  const puffs = new Pool(900, look(PUFF_V, PUFF_F, u), 5), bits = new Pool(900, smallLook, 6), lights = new Pool(1100, smallLook, 7), rain = new Pool(420, smallLook, 4), live = new Pool(64, smallLook, 3);
  const marks = new Pool(3600, look(MARK_V, MARK_F, u, { blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, side: THREE.DoubleSide }), 2, 16, 'm');

  /* ---------- flames, weather, wind lines, planks ---------- */
  const flameD = new Float32Array(48 * 12), flameB = new THREE.InstancedInterleavedBuffer(flameD, 12), flame = (() => { const g = new THREE.InstancedBufferGeometry(), P = [], I = [], A = 12, L = 9; for (let j = 0; j <= L; j++) for (let i = 0; i <= A; i++) P.push(cos(i / A * TAU), sin(i / A * TAU), (j / L) ** 1.2); for (let j = 0; j < L; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); flameB.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 3; i++) g.setAttribute('f' + i, new THREE.InterleavedBufferAttribute(flameB, 4, i * 4)); return mesh(g, look(FLAME_V, FLAME_F, u, { side: THREE.DoubleSide }), 6.5); })();
  const skyU = { ...u, fall: U(1), amount: U(0), shut: U(0.01), look: U(0), mid: U(v3()), box: U(new THREE.Vector2()), size: U(new THREE.Vector2()), tone: U(v3()), tone2: U(v3()) }, air = (() => { const g = quads(), n = 1800; g.setAttribute('r', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, random), 4)); return mesh(g, look(SKY_V, SKY_F, skyU), 8); })();
  const rushU = { now: u.now, amount: U(0), aspect: U(1.78) }, rush = (() => { const g = quads(); g.setAttribute('r', new THREE.InstancedBufferAttribute(Float32Array.from({ length: 88 }, random), 2)); g.instanceCount = 44; return mesh(g, look(RUSH_V, RUSH_F, rushU, { depthTest: false }), 9); })();
  const BOARDS = 48, wood = makePlanks(), planks = new THREE.InstancedMesh(wood.geometry, wood.material, BOARDS), board = Array.from({ length: BOARDS }, () => ({ p: v3(), v: v3(), w: v3(), r: new THREE.Euler(), life: 0, floor: 0 })), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = v3(), NONE = new THREE.Matrix4().makeScale(0, 0, 0); let boardI = 0, boardsOn = false;
  planks.castShadow = planks.receiveShadow = true; planks.frustumCulled = false; planks.visible = false; planks.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < BOARDS; i++) planks.setMatrixAt(i, NONE); scene.add(planks);

  /* ---------- the road as a table: height and slope anywhere, without making garbage ---------- */
  let road = new Float32Array(0), rows = 0; const STEP = 0.5, at = { x: 0, y: 0, z: 0, sx: 0, sz: 0 };
  function survey() { rows = floor(W.LENGTH / STEP); road = new Float32Array(rows * 6); for (let i = 0; i < rows; i++) { const s = i * STEP, p = W.track(s); road.set([p.x, W.roadTop(s, 0), p.z, p.tx, p.tz, p.bank], i * 6); } }
  function on(s, x) { const L = W.LENGTH; s = ((s % L) + L) % L; const f = s / STEP, i = min(rows - 1, floor(f)), j = (i + 1) % rows, k = f - i, a = i * 6, b = j * 6, R = road, tx = R[a + 3], tz = R[a + 4], bank = R[a + 5] + (R[b + 5] - R[a + 5]) * k, up = (R[b + 1] - R[a + 1]) / STEP; at.x = R[a] + (R[b] - R[a]) * k - tz * x; at.z = R[a + 2] + (R[b + 2] - R[a + 2]) * k + tx * x; at.y = R[a + 1] + (R[b + 1] - R[a + 1]) * k - bank * x; at.sx = up * tx + bank * tz; at.sz = up * tz - bank * tx; return at; }

  /* ---------- light of the map ---------- */
  let sun = null;
  function setMap(id) {
    if (W.ID !== id) W.useMap(id); map = W.ID; sky = SKIES[map] || SKIES.island; const c = new THREE.Color(), set = (t, hex, k) => { c.set(hex); t.value.set(c.r * k, c.g * k, c.b * k); };
    u.sunDir.value.set(...W.SUN).normalize(); set(u.sunCol, W.SUN_COLOR, W.SUN_POWER / PI); set(u.skyCol, W.SKY_COLOR, W.LOOK.fill / PI * 1.5); set(u.groundCol, W.GROUND_COLOR, W.LOOK.fill / PI * 1.5); u.day.value = sky.day; u.wind.value.set(...sky.wind);
    if (sky.glow) { u.glowA.value.set(0.95, 0.16, 0.75); u.glowB.value.set(0.08, 0.62, 0.95); } else { u.glowA.value.set(0, 0, 0); u.glowB.value.set(0, 0, 0); }
    skyU.fall.value = sky.fall; skyU.shut.value = sky.long; skyU.look.value = sky.look; skyU.box.value.set(...sky.box); skyU.size.value.set(...sky.size); skyU.tone.value.set(...sky.tone); skyU.tone2.value.set(...sky.tone2); air.geometry.instanceCount = sky.count; cover = 1;
    survey(); clear();
  }

  /* ---------- what a kart leaves behind ---------- */
  const own = Array.from({ length: 12 }, () => ({ stage: 0, was: '', wet: 0, boost: 0, tone: ORANGE, wheels: Array.from({ length: 4 }, () => ({ on: false, x: 0, y: 0, z: 0, sx: 0, sy: 0, sz: 0, dx: 0, dz: 0, a: 0, run: 0 })) }));
  const gone = v => v > 0 ? v : 0, kindOf = w => w.g ? w.g.kind || (w.g.verge ? W.MAP.verge : W.surface(w.g.s, w.g.x)) : W.MAP.base;
  const inTunnel = s => W.TUNNEL !== null && W.within(s, W.TUNNEL.a, W.TUNNEL.b), wetAt = s => map === 'neon' && !inTunnel(s);
  const spot = [0, 0, 0], foot = (k, w) => { for (let a = 0; a < 3; a++) spot[a] = k.p[a] + w.point[a]; return spot; }; // w.point is measured from the middle of the kart
  function mark(k, w, p, o, kind, a) {
    const g = w.g; if (a < 0.03) { o.on = false; return; }
    const y = p[1] + 0.012, nx = g.n[0], ny = g.n[1], nz = g.n[2]; let dx = p[0] - o.x, dy = y - o.y, dz = p[2] - o.z, l = hypot(dx, dy, dz);
    if (o.on && l > 3) o.on = false;
    if (!o.on) { o.on = true; o.x = p[0]; o.y = y; o.z = p[2]; o.a = 0; o.dx = o.dz = 0; o.sx = k.X[0] * 0.11; o.sy = k.X[1] * 0.11; o.sz = k.X[2] * 0.11; return; }
    if (l < 0.3) return; dx /= l; dy /= l; dz /= l; if (l < 1.25 && o.dx * dx + o.dz * dz > 0.9993 && abs(a - o.a) < 0.12) return;
    let sx = dy * nz - dz * ny, sy = dz * nx - dx * nz, sz = dx * ny - dy * nx; const m = hypot(sx, sy, sz) || 1, wide = (kind === 1 ? 0.15 : 0.11) / m; sx *= wide; sy *= wide; sz *= wide; if (!o.dx && !o.dz) { o.sx = sx; o.sy = sy; o.sz = sz; }
    const i = marks.next(kind === 1 ? 34 : 18), d = marks.d; o.run = (o.run + l) % 380; d[i] = o.x; d[i + 1] = o.y; d[i + 2] = o.z; d[i + 3] = now; d[i + 4] = p[0]; d[i + 5] = y; d[i + 6] = p[2]; d[i + 7] = kind + gone(o.run - l) / 400; d[i + 8] = o.sx; d[i + 9] = o.sy; d[i + 10] = o.sz; d[i + 11] = o.a; d[i + 12] = sx; d[i + 13] = sy; d[i + 14] = sz; d[i + 15] = a;
    o.x = p[0]; o.y = y; o.z = p[2]; o.sx = sx; o.sy = sy; o.sz = sz; o.dx = dx; o.dz = dz; o.a = a;
  }
  const stageOf = k => k.stage !== undefined ? k.stage : k.slide ? k.charge >= 1 ? 3 : k.charge > 0.66 ? 2 : k.charge > 0.33 ? 1 : 0 : 0;

  function wheel(k, o, i, dt, lod, me) {
    const w = k.wheels[i], back = i > 1, m = o.wheels[i]; if (!w.touch || !w.point || !w.g) { m.on = false; return; }
    const kind = kindOf(w), G = GROUND[kind] || GROUND.dirt, v = k.v, P = foot(k, w), h = w.g.h, sx = -w.g.n[0] / w.g.n[1], sz = -w.g.n[2] / w.g.n[1], fast = clamp((hypot(v[0], v[2]) - 3) / 20, 0, 1.3), side = i % 2 ? 1 : -1, X = k.X, Z = k.Z;
    const burn = back ? w.burn || 0 : 0, brake = clamp(k.brake || 0, 0, 1), slip = clamp((w.slip - 0.13) * 4, 0, 1) * min(1, fast * 1.6), hard = max(slip, burn, brake > 0.6 && fast > 0.35 ? brake * 0.6 : 0, k.spinT > 0 ? 0.8 : 0, back && k.slide ? 0.75 : 0), wet = wetAt(w.g.s);
    // dust, snow and smoke
    let rate = kind === 'water' ? G.roll * fast : (back ? 1 : 0.25) * G.roll * fast * fast + G.slip * hard; if (wet && kind !== 'water') rate *= 0.6;
    const col = G.puff === SMOKE && burn > 0.5 && kind !== 'dirt' && kind !== 'grass' ? WHITE : G.c, veil = me ? 0.8 : 1;
    for (let n = some(rate * lod * dt); n > 0; n--) { const late = random() * dt, r = rand(0.25, 0.62), f = 0.75 + 0.5 * fast;
      put(puffs, G.puff, P[0] - v[0] * late + rand(-0.1, 0.1), P[1] + 0.05, P[2] - v[2] * late + rand(-0.1, 0.1), v[0] * r + X[0] * side * rand(-0.2, 1.1) + Z[0] * burn * 3, G.up * rand(0.4, 1.2) * f, v[2] * r + X[2] * side * rand(-0.2, 1.1) + Z[2] * burn * 3, G.life * rand(0.7, 1.3), G.size * rand(0.8, 1.2), G.grow * rand(0.7, 1.35) * (0.7 + 0.5 * max(hard, w.rough ? 0.7 : 0)), G.puff === SMOKE ? -0.35 : G.puff === SNOW ? 2.6 : 7, G.puff === SMOKE ? 2.4 : 1.7, col, G.a * rand(0.55, 1) * veil * (0.65 + 0.35 * max(hard, w.rough ? 1 : 0, kind === 'water' ? 1 : 0)), h, sx, sz, late); }
    // blades, crumbs, shavings
    for (let n = some(G.many * (kind === 'water' ? fast : (w.rough ? fast : 0.25 * fast) + (kind === 'ice' ? 1.6 : 0.9) * slip + burn) * lod * dt); n > 0; n--) { const late = random() * dt, r = rand(0.2, 0.6), c = G.bits[floor(random() * G.bits.length)];
      put(bits, G.bit, P[0] - v[0] * late, P[1] + 0.05, P[2] - v[2] * late, v[0] * r + rand(-1.2, 1.2) + X[0] * side * rand(0, 1.8), rand(1.2, 3.8) * (0.6 + 0.5 * fast), v[2] * r + rand(-1.2, 1.2) + X[2] * side * rand(0, 1.8), rand(0.45, 0.9), G.big * rand(0.6, 1.4), 0, G.bit === BLADE ? 7 : 11, G.bit === BLADE ? 1.6 : 0.6, c, 1, h, sx, sz, late); }
    // a fan of water behind every wheel on the wet road
    if (wet && kind !== 'water' && fast > 0.25) { const force = (fast - 0.15) * (back ? 1 : 0.35) * (kind === 'metal' ? 0.7 : 1);
      for (let n = some(26 * force * lod * dt); n > 0; n--) { const late = random() * dt, r = rand(0.3, 0.55); put(puffs, MIST, P[0] - v[0] * late, P[1] + 0.08, P[2] - v[2] * late, v[0] * r + X[0] * side * rand(0.1, 1.1), rand(0.8, 2.3) * force, v[2] * r + X[2] * side * rand(0.1, 1.1), rand(0.35, 0.65), 0.12, rand(0.4, 0.85), 3.5, 1.9, SPRAY, 0.27 * veil, h, sx, sz, late); }
      for (let n = some(34 * force * lod * dt); n > 0; n--) { const late = random() * dt, r = rand(0.35, 0.75); put(bits, DROP, P[0] - v[0] * late, P[1] + 0.06, P[2] - v[2] * late, v[0] * r + rand(-0.6, 0.6) + X[0] * side * rand(0, 1.4), rand(1, 3.6) * force, v[2] * r + rand(-0.6, 0.6) + X[2] * side * rand(0, 1.4), rand(0.25, 0.5), rand(0.008, 0.02), 0, 11, 0.5, WETDROP, 0.8, h, sx, sz, late); } }
    // marks on the road
    const down = hard; if (kind === 'water') m.on = false; else if (G.mark === 1) mark(k, w, P, m, 1, back || down > 0.2 ? clamp(G.track + 0.3 * down, 0, 1) : 0); else if (G.mark === 2) mark(k, w, P, m, 2, down > 0.08 ? 0.35 + 0.6 * down : 0); else if (wet && down < 0.15) mark(k, w, P, m, 3, back && fast > 0.2 ? 0.5 : 0); else mark(k, w, P, m, 0, max(back ? G.track : 0, down > 0.12 ? 0.3 + 0.7 * down : 0));
    if (!back) return;
    // the slide pays in: sparks in three steps
    const st = o.stage; if (k.slide && st > 0) { const c = STAGE[st];
      for (let n = some((40 + 30 * st) * lod * dt); n > 0; n--) { const late = random() * dt, r = rand(0.4, 0.8), out = side * rand(-0.4, 1) - k.slide * rand(0, 1.2); put(lights, SPARK, P[0] - v[0] * late, P[1] + 0.05, P[2] - v[2] * late, v[0] * r + X[0] * out * 2.6 + rand(-0.7, 0.7), rand(0.8, 3.4) + st * 0.35, v[2] * r + X[2] * out * 2.6 + rand(-0.7, 0.7), rand(0.18, 0.46), rand(0.014, 0.026) + st * 0.002, 0, 13, 0.7, c, 1, h, sx, sz, late); }
      if (random() < dt * 9 * st * lod) put(lights, GLINT, P[0] + rand(-0.15, 0.15), P[1] + rand(0.05, 0.3), P[2] + rand(-0.15, 0.15), v[0] * 0.92, 0.6, v[2] * 0.92, 0.2, rand(0.16, 0.3), 0, 0, 0.1, c, 0.8, h, sx, sz);
      const f = 0.85 + 0.15 * sin(now * 61 + i * 2) + 0.1 * sin(now * 37 + k.id); put(live, GLOW, P[0], P[1] + 0.1, P[2], 0, 0, 0, 1, (0.22 + 0.04 * st) * f, 0, 0, 0.12, c, 0.32, h, sx, sz); put(live, POOL, P[0], h + 0.03, P[2], -sx, 1, -sz, 1, (0.75 + 0.15 * st) * f, 0, 0, 0, c, 0.14, h, sx, sz); }
  }

  function splash(k, force, h, sx, sz) { // a whole sheet of water to both sides
    const v = k.v, X = k.X, x = k.p[0], z = k.p[2], me = k === hero ? 0.75 : 1;
    for (let i = 0; i < 26 * force + 8; i++) { const sd = i % 2 ? 1 : -1, a = rand(0.3, 1), f = rand(0.35, 0.7), l = rand(-0.9, 0.7); put(puffs, MIST, x + X[0] * sd * 0.65 - k.Z[0] * l, h + 0.12, z + X[2] * sd * 0.65 - k.Z[2] * l, v[0] * f + X[0] * sd * a * 5 * force, rand(2, 5) * force + 0.6, v[2] * f + X[2] * sd * a * 5 * force, rand(0.45, 0.8), 0.2, rand(0.6, 1.3), 8, 1.3, GROUND.water.c, 0.6 * me, h, sx, sz); }
    for (let i = 0; i < 64 * force + 12; i++) { const sd = i % 2 ? 1 : -1, a = rand(0.2, 1.2), f = rand(0.3, 0.8), l = rand(-0.9, 0.7); put(bits, DROP, x + X[0] * sd * 0.65 - k.Z[0] * l, h + 0.1, z + X[2] * sd * 0.65 - k.Z[2] * l, v[0] * f + X[0] * sd * a * 5.5 * force, rand(2, 7) * (0.4 + 0.6 * force), v[2] * f + X[2] * sd * a * 5.5 * force, rand(0.5, 0.95), rand(0.01, 0.034), 0, 12, 0.4, GROUND.water.bits[i % 2], 0.95, h, sx, sz); }
    wave(x, h + 0.03, z, sx, sz, 0.5, 2.4, 0.7, 0.45); wave(x, h + 0.03, z, sx, sz, 0.3, 1.5, 0.5, 0.4);
  }
  const ring = (x, y, z, sx, sz, from, to, life, c, a, vx = 0, vz = 0) => put(lights, RING, x, y, z, -sx, 1, -sz, life, from, to - from, 0, 0, c, a, vx, vx * sx + vz * sz, vz);
  const wave = (x, y, z, sx, sz, from, to, life, a) => put(lights, RIPPLE, x, y, z, -sx, 1, -sz, life, from, to - from, 0, 0, WHITE, a, y, sx, sz);
  const hoop = (k, back, c, a, to, life = 0.34) => over || put(lights, RING, k.p[0] + k.Z[0] * back, k.p[1] + 0.25, k.p[2] + k.Z[2] * back, k.Z[0], k.Z[1], k.Z[2], life, 0.95, to * 0.6, 0, 0, c, a, k.v[0] * 0.92, k.v[1], k.v[2] * 0.92); // stands across the way of the kart and goes along with it
  const glow = (x, y, z, c, a, size, life) => put(lights, GLOW, x, y, z, 0, 0, 0, life, size, size * 0.5, 0, 0.12, c, a, -99, 0, 0);
  function burst(n, x, y, z, force, c, size, h, sx, sz, vx = 0, vy = 0, vz = 0, kind = SPARK, life = 0.5, grav = 11) { for (let i = 0; i < n; i++) { const a = random() * TAU, e = rand(-0.35, 1), r = Math.sqrt(1 - e * e), f = force * rand(0.35, 1); put(lights, kind, x, y, z, vx + cos(a) * r * f, vy + e * f, vz + sin(a) * r * f, life * rand(0.6, 1.3), size * rand(0.7, 1.4), 0, grav, 0.9, c, 1, h, sx, sz); } }
  function cloud(n, x, y, z, force, G, h, sx, sz, vx = 0, vz = 0, big = 1, flat = false) { for (let i = 0; i < n; i++) { const a = flat ? (i + random() * 0.6) / n * TAU : random() * TAU, f = force * rand(0.6, 1.1); put(puffs, G.puff, x + cos(a) * 0.4 * big, y, z + sin(a) * 0.4 * big, vx + cos(a) * f, flat ? rand(0.2, 0.9) : rand(0.3, 1) * force * 0.6, vz + sin(a) * f, G.life * rand(0.8, 1.4), G.size * 1.3 * big, G.grow * rand(0.9, 1.4) * big, G.puff === SMOKE ? -0.3 : 2.6, 2.6, G.c, min(0.85, G.a * 1.25), h, sx, sz); } }
  function scatter(n, kind, cols, x, y, z, force, size, h, sx, sz, vx = 0, vz = 0, life = 0.9, grav = 11) { for (let i = 0; i < n; i++) { const a = random() * TAU, f = force * rand(0.3, 1); put(bits, kind, x, y, z, vx + cos(a) * f, rand(0.3, 1.1) * force, vz + sin(a) * f, life * rand(0.7, 1.2), size * rand(0.6, 1.4), 0, grav, 0.6, cols[i % cols.length], 1, h, sx, sz); } }
  function smash(c, k) { on(c.s, c.x); const { x, y, z, sx, sz } = at, py = y + 1.05;
    for (let i = 0; i < 10; i++) { const b = board[boardI++ % BOARDS]; b.p.set(x + rand(-0.5, 0.5), py + rand(-0.5, 0.5), z + rand(-0.5, 0.5)); b.v.set(k.v[0] * 0.6 + rand(-5, 5), rand(2, 7), k.v[2] * 0.6 + rand(-5, 5)); b.w.set(rand(-12, 12), rand(-12, 12), rand(-12, 12)); b.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); b.floor = y + 0.05; b.life = rand(1, 1.7); } boardsOn = true;
    cloud(8, x, py, z, 2.6, GROUND.wood, y, sx, sz, k.v[0] * 0.35, k.v[2] * 0.35); scatter(16, BLADE, GROUND.wood.bits, x, py, z, 5, 0.07, y, sx, sz, k.v[0] * 0.5, k.v[2] * 0.5); burst(14, x, py, z, 6, GOLD, 0.03, y, sx, sz, k.v[0] * 0.5, 1, k.v[2] * 0.5); burst(7, x, py, z, 2.6, GOLD, 0.3, -99, 0, 0, k.v[0] * 0.7, 1, k.v[2] * 0.7, GLINT, 0.5, 0); glow(x, py, z, HOT, 0.45, 1.3, 0.16); }

  /* ---------- events ---------- */
  let hero = null, race = null, party = 0, cover = 1, over = false; const gfx = { x: 0, y: 0, z: 0, h: 0, sx: 0, sz: 0, G: GROUND.dirt, vx: 0, vz: 0 };
  function where(k) { const w = k.wheels[2], g = w && w.g, o = gfx; if (g && g.n) { o.sx = -g.n[0] / g.n[1]; o.sz = -g.n[2] / g.n[1]; o.h = g.h - (w.point ? o.sx * w.point[0] + o.sz * w.point[2] : 0); } else { o.sx = o.sz = 0; o.h = k.p[1] - 0.46; } o.x = k.p[0]; o.y = k.p[1]; o.z = k.p[2]; o.vx = k.v[0]; o.vz = k.v[2]; o.G = GROUND[g ? kindOf(w) : W.MAP.base] || GROUND.dirt; return o; }
  function event(e) {
    const { type, k } = e; if (!k || !k.p) return; const v = e.v ?? 0.5, cam = camera.position; if (type !== 'finish' && hypot(k.p[0] - cam.x, k.p[2] - cam.z) > 110) return;
    const { x, y, z, h, sx, sz, G, vx, vz } = where(k), X = k.X, me = k === hero || (race && k === race.me);
    if (type === 'wall') { const sd = e.more || 1, wx = x + X[0] * sd * 0.8, wz = z + X[2] * sd * 0.8, verge = GROUND[W.MAP.verge]; burst(8 + v * 22 | 0, wx, y, wz, 4 + v * 4, HOT, 0.022, h, sx, sz, vx * 0.5, 1, vz * 0.5); cloud(3 + v * 6 | 0, wx, y - 0.2, wz, 1.5 + v * 2, verge, h, sx, sz, vx * 0.3, vz * 0.3); scatter(4 + v * 14 | 0, verge.bit, verge.bits, wx, y - 0.2, wz, 3.5, verge.big, h, sx, sz, vx * 0.4, vz * 0.4); if (v > 0.35) glow(wx, y, wz, HOT, 0.5 * v, 0.9, 0.13); }
    else if (type === 'kart') { const o = e.more && e.more.p ? e.more.p : k.p, a = (x + o[0]) / 2, b = (z + o[2]) / 2, c = (y + o[1]) / 2 + 0.1; burst(5 + v * 14 | 0, a, c, b, 4, GOLD, 0.022, h, sx, sz, vx * 0.8, 1, vz * 0.8); burst(2 + v * 3 | 0, a, c, b, 1.6, PALE, 0.32, -99, 0, 0, vx, 0.6, vz, GLINT, 0.35, 0); if (v > 0.5) glow(a, c, b, PALE, 0.3, 0.8, 0.12); }
    else if (type === 'thing') { const o = e.more || k, p = o.p || k.p; if (o.kind === 'coconut') { if (map === 'frost') { cloud(4 + v * 6 | 0, p[0], p[1], p[2], 2, GROUND.powder, h, sx, sz, vx * 0.6, vz * 0.6, 0.7); scatter(10, CLUMP, GROUND.snow.bits, p[0], p[1], p[2], 3.5, 0.06, h, sx, sz, vx * 0.7, vz * 0.7); } else if (map === 'island') scatter(6, BLADE, [HUSK], p[0], p[1], p[2], 3, 0.05, h, sx, sz, vx * 0.7, vz * 0.7); } burst(3 + v * 8 | 0, p[0], p[1], p[2], 2.4, PALE, 0.22, -99, 0, 0, vx * 0.8, 0.8, vz * 0.8, GLINT, 0.35, 0); cloud(2, p[0], h + 0.1, p[2], 1.4, G, h, sx, sz, vx * 0.4, vz * 0.4); }
    else if (type === 'land') { if (G === GROUND.water) return splash(k, 0.5 + v * 0.5, h, sx, sz); const wet = wetAt(k.s); cloud(8 + v * 14 | 0, x, h + 0.1, z, 2.5 + v * 3.5, wet ? GROUND.water : G, h, sx, sz, vx * 0.45, vz * 0.45, 0.9 + v * 0.4, true); scatter(4 + v * 18 | 0, wet ? DROP : G.bit, wet ? GROUND.water.bits : G.bits, x, h + 0.1, z, 3 + v * 2, wet ? 0.02 : G.big, h, sx, sz, vx * 0.5, vz * 0.5); ring(x + vx * 0.05, h + 0.04, z + vz * 0.05, sx, sz, 0.7, 2.2 + v * 1.6, 0.42, G.puff === SNOW ? [1.2, 1.3, 1.5] : [1.5, 1.25, 0.95], 0.45 + v * 0.3, vx * 0.6, vz * 0.6); }
    else if (type === 'jump') { burst(8, x, y - 0.1, z, 2, GOLD, 0.24, -99, 0, 0, vx * 0.9, 0.5, vz * 0.9, GLINT, 0.5, 0); }
    else if (type === 'pad' || type === 'nitro') { const c = type === 'pad' ? CYAN : VIOLET; ring(x + vx * 0.04, h + 0.05, z + vz * 0.04, sx, sz, 0.6, 2.1, 0.36, c, 0.42, vx * 0.8, vz * 0.8); hoop(k, -0.9, c, 0.35, 1.7); for (let i = -1; i < 2; i += 2) burst(11, x + k.X[0] * i * 0.7 + k.Z[0] * 0.8, h + 0.15, z + k.X[2] * i * 0.7 + k.Z[2] * 0.8, 3.4, c, 0.024, h, sx, sz, vx * 0.6 + k.X[0] * i * 2, 2, vz * 0.6 + k.X[2] * i * 2); puffOff(k, 6, h, sx, sz); own[k.id].tone = c; }
    else if (type === 'slideTurbo') { const st = clamp(e.more > 0 ? e.more : v > 0.95 ? 3 : v > 0.66 ? 2 : 1, 1, 3), c = STAGE[st]; own[k.id].tone = c; hoop(k, -0.9, c, 0.3, 1.1 + st * 0.25); burst(10 + st * 8, x + k.Z[0] * 0.8, h + 0.2, z + k.Z[2] * 0.8, 3 + st, c, 0.026, h, sx, sz, vx * 0.5, 1.5, vz * 0.5); puffOff(k, 3 + st, h, sx, sz); }
    else if (type === 'rocket') { own[k.id].tone = CYAN; hoop(k, -0.9, CYAN, 0.4, 2.4, 0.5); ring(x, h + 0.05, z, sx, sz, 0.8, 2.8, 0.5, CYAN, 0.5, vx * 0.6, vz * 0.6); burst(40, x + k.Z[0] * 0.9, y - 0.1, z + k.Z[2] * 0.9, 5, CYAN, 0.028, h, sx, sz, k.Z[0] * 5, 1.5, k.Z[2] * 5); burst(9, x, y + 0.2, z, 3, GOLD, 0.34, -99, 0, 0, vx, 1, vz, GLINT, 0.6, 0); puffOff(k, 20, h, sx, sz); }
    else if (type === 'draft') { hoop(k, -1, AIRY, 0.6, 1.9, 0.45); for (let i = 0; i < 26; i++) airLine(k, 0, 0.45); }
    else if (type === 'crate') { if (e.c) smash(e.c, k); }
    else if (type === 'fruit') { if (!e.c) return; on(e.c.s, e.c.x); const a = at.x, b = at.y + 0.75, c = at.z; scatter(7, DROP, [JUICE], a, b, c, 3, 0.03, h, sx, sz, vx * 0.75, vz * 0.75, 0.5); burst(me ? 6 : 3, a, b, c, 1.6, GOLD, 0.24, -99, 0, 0, vx * 0.9, 1.2, vz * 0.9, GLINT, 0.5, 0); }
    else if (type === 'use') { if (e.item === 'turbo') { own[k.id].tone = ORANGE; hoop(k, -0.9, ORANGE, 0.35, 1.8); burst(26, x + k.Z[0] * 0.9, y - 0.1, z + k.Z[2] * 0.9, 4, ORANGE, 0.026, h, sx, sz, vx * 0.4, 1.5, vz * 0.4); puffOff(k, 8, h, sx, sz); }
      else if (e.item === 'bubble') { for (let i = 0; i < 2; i++) put(lights, RING, x + vx * 0.1 * i, y + 0.3, z + vz * 0.1 * i, i ? 0.01 : k.Z[0], i ? 1 : k.Z[1], i ? 0.01 : k.Z[2], 0.5, 0.6, 1.5, 0, 0, CYAN, 0.45, vx, 0, vz); burst(12, x, y + 0.3, z, 3, PALE, 0.26, -99, 0, 0, vx * 0.95, 0.6, vz * 0.95, GLINT, 0.6, 0); }
      else { const a = x - k.Z[0] * 1.6, b = z - k.Z[2] * 1.6; cloud(6, a, y, b, 2, GROUND.stone, h, sx, sz, vx * 0.8, vz * 0.8, 0.8); burst(8, a, y + 0.1, b, 3, GOLD, 0.24, -99, 0, 0, vx, 0.8, vz, GLINT, 0.4, 0); } }
    else if (type === 'pop') { for (let i = 0; i < 26; i++) { const a = random() * TAU, b = rand(-0.5, 1), r = Math.sqrt(1 - b * b), c = RAINBOW[i % 7]; put(lights, i % 3 ? SPARK : GLINT, x + cos(a) * r * 1.4, y + 0.35 + b * 1.4, z + sin(a) * r * 1.4, vx * 0.85 + cos(a) * r * 3, b * 3, vz * 0.85 + sin(a) * r * 3, rand(0.25, 0.55), i % 3 ? 0.02 : 0.26, 0, 6, 1.5, c, 0.8, -99, 0, 0); } scatter(22, DROP, [SPRAY], x, y + 0.5, z, 4.5, 0.022, h, sx, sz, vx * 0.8, vz * 0.8, 0.6); hoop(k, 0, CYAN, 0.6, 2.2, 0.3); }
    else if (type === 'whirl') { cloud(12, x, h + 0.1, z, 3.6, G, h, sx, sz, vx * 0.3, vz * 0.3, 1.1, true); burst(10, x, y + 0.9, z, 2.4, GOLD, 0.3, -99, 0, 0, vx * 0.6, 0.8, vz * 0.6, GLINT, 0.8, 0); }
    else if (type === 'boom') { glow(x - k.Z[0], y + 0.2, z - k.Z[2], HOT, 0.5, 1.5, 0.14); hoop(k, -0.9, GOLD, 0.5, 2.4, 0.35); ring(x, h + 0.05, z, sx, sz, 0.6, 2.3, 0.4, GOLD, 0.5, vx * 0.5, vz * 0.5); burst(34, x, y + 0.2, z, 8, GOLD, 0.03, h, sx, sz, vx * 0.4, 1.5, vz * 0.4); scatter(20, CLUMP, [PINE, JUICE], x, y + 0.2, z, 6, 0.06, h, sx, sz, vx * 0.4, vz * 0.4); scatter(14, LEAF, LEAVES, x, y + 0.3, z, 5, 0.13, h, sx, sz, vx * 0.3, vz * 0.3, 1.2, 6); for (let i = 0; i < 9; i++) put(puffs, SMOKE, x + rand(-0.5, 0.5), y + rand(0, 0.5), z + rand(-0.5, 0.5), vx * 0.3 + rand(-2.5, 2.5), rand(0.8, 2.6), vz * 0.3 + rand(-2.5, 2.5), rand(0.6, 1.1), 0.35, rand(0.8, 1.4), -0.5, 2.2, SMOKES[i % 2], 0.6, h, sx, sz); }
    else if (type === 'hurt') burst(6, x, y + 1, z, 1.6, GOLD, 0.26, -99, 0, 0, vx * 0.7, 0.8, vz * 0.7, GLINT, 0.9, 0);
    else if (type === 'splash') splash(k, clamp(v, 0.2, 1), h, sx, sz);
    else if (type === 'trick') { hoop(k, -0.6, RAINBOW[floor(random() * 7)], 0.4, 1.8, 0.4); for (let i = 0; i < 12; i++) burst(1, x, y, z, 3.2, RAINBOW[i % 7], 0.28, -99, 0, 0, vx * 0.95, k.v[1] * 0.8, vz * 0.95, GLINT, 0.6, 0); }
    else if (type === 'trickDone') { ring(x + vx * 0.05, h + 0.05, z + vz * 0.05, sx, sz, 0.6, 2.6, 0.45, GOLD, 0.6, vx * 0.8, vz * 0.8); for (let i = 0; i < 28; i++) burst(1, x, h + 0.2, z, 5, RAINBOW[i % 7], i % 2 ? 0.026 : 0.28, h, sx, sz, vx * 0.8, 1.8, vz * 0.8, i % 2 ? SPARK : GLINT, 0.6, i % 2 ? 9 : 2); }
    else if (type === 'finish') { if (me || (race && k === race.mate)) { if (me) party = 7; } else scatter(24, PAPER, PAPERS, x, y + 1, z, 5, 0.09, h, sx, sz, vx * 0.7, vz * 0.7, 2.2, 5); }
  }
  function puffOff(k, n, h, sx, sz) { for (let i = 0; i < n; i++) { const sd = i % 2 ? 0.25 : -0.25, r = rand(0.1, 0.5); put(puffs, SMOKE, k.p[0] + k.X[0] * sd + k.Z[0], k.p[1] + 0.15, k.p[2] + k.X[2] * sd + k.Z[2], k.v[0] * r + k.Z[0] * rand(1, 5) + rand(-0.8, 0.8), rand(0.2, 1.1), k.v[2] * r + k.Z[2] * rand(1, 5) + rand(-0.8, 0.8), rand(0.4, 0.8), 0.14, rand(0.5, 0.9), -0.6, 2.5, SMOKES[0], 0.4, h, sx, sz); } }
  function airLine(k, dt, strong) { const a = rand(-0.35, PI + 0.35), r = rand(0.95, 1.5), f = rand(1.5, 3.5), late = random() * dt, X = k.X, Y = k.Y, Z = k.Z, s = cos(a) * r, up = sin(a) * r * 0.85 + 0.15; put(lights, AIR, k.p[0] + X[0] * s + Y[0] * up - Z[0] * f, k.p[1] + X[1] * s + Y[1] * up - Z[1] * f, k.p[2] + X[2] * s + Y[2] * up - Z[2] * f, k.v[0] * 0.35, k.v[1] * 0.5, k.v[2] * 0.35, rand(0.28, 0.42), rand(0.008, 0.016), rand(1.2, 2.6), 0, 0.12, AIRY, strong, -99, 0, 0, late); }

  /* ---------- fireworks: a queue of shells ---------- */
  const SHELLS = 24, shell = new Float32Array(SHELLS * 6); let shellI = 0; // when, x, y, z, colour, form
  function fireworks(place = 1, n = 0) { // the finishing place, 1 to 6 (more for a better one), or a spot on the ground { x, y, z }
    const spot = typeof place === 'object' && place, r = random() * 7; n ||= spot ? 9 : [14, 11, 9, 6, 6, 6][clamp(place, 1, 6) - 1]; if (calm) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) { const j = (shellI++ % SHELLS) * 6, an = random() * TAU, d = rand(4, 17); shell[j] = now + 0.15 + i * rand(0.55, 0.75); if (spot) { shell[j + 1] = spot.x + cos(an) * d; shell[j + 2] = spot.y; shell[j + 3] = spot.z + sin(an) * d; } else { shell[j + 1] = i % 2 ? rand(9, 17) : -rand(9, 17); shell[j + 2] = 1e6; shell[j + 3] = rand(16, 40); } shell[j + 4] = (i * 2 + r) % 7; shell[j + 5] = i % 3 + 1; }
  }
  function shells() {
    for (let j = 0; j < SHELLS * 6; j += 6) { const f = shell[j + 5]; if (!f || now < shell[j]) continue; if (shell[j + 2] > 1e5) { if (!hero) continue; if (over) { ahead.set(shell[j + 1] / 17 * 0.75, rand(0.3, 0.8), 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(shell[j + 3] * 0.35 + 9).add(camera.position); shell[j + 1] = ahead.x + hero.v[0] * 0.5; shell[j + 2] = max(ahead.y, hero.p[1] + 3); shell[j + 3] = ahead.z + hero.v[2] * 0.5; shell[j + 5] = f + 10; continue; } else { on(hero.s + shell[j + 3] + gone(hero.speed), shell[j + 1]); shell[j + 1] = at.x; shell[j + 2] = at.y; shell[j + 3] = at.z; } } const x = shell[j + 1], y = shell[j + 2], z = shell[j + 3], c = RAINBOW[floor(shell[j + 4])], c2 = RAINBOW[floor(shell[j + 4] + 3) % 7];
      if (f < 9) { const up = rand(9, 15); shell[j + 2] = y + up; shell[j + 5] = f + 10; shell[j] = now + 0.75; put(lights, STAR, x, y, z, rand(-0.6, 0.6), up * 1.66 + 3.6, rand(-0.6, 0.6), 0.78, 0.07, 0, 9, 0.6, HOT, 1, -99, 0, 0); continue; }
      shell[j + 5] = 0; const form = f - 10; glow(x, y, z, c, over ? 0.45 : 1, over ? 2.4 : 4, 0.2);
      const n = form === 3 ? 72 : 60; for (let i = 0; i < n; i++) { const b = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - b * b), a = i * 2.39996; let ux = cos(a) * r, uy = b, uz = sin(a) * r, s = 15, col = i % 4 ? c : c2;
          if (form === 2) { const t = i / n * TAU; ux = cos(t); uz = sin(t) * 0.8; uy = sin(t) * 0.6; s = i % 3 ? 15 : 7; col = i % 3 ? c : c2; } // a hoop with a heart
          if (form === 3) { const arm = i % 8, t = arm / 8 * TAU, l = 0.35 + 0.65 * floor(i / 8) / 9; ux = cos(t) * l; uz = sin(t) * l; uy = 0.55 * l + 0.1; s = 17; col = arm % 2 ? c : RAINBOW[3]; } // a palm crown
          put(lights, STAR, x, y, z, ux * s, uy * s, uz * s, rand(1, 1.6), 0.12, 0, 5, 1.6, col, 1, -99, 0, 0); } }
  }
  function confetti(dt) { if (party <= 0 || !hero) return; party -= dt; for (let n = some((calm ? 60 : 210) * dt * min(1, party)); n > 0; n--) { const go = gone(hero.speed); on(hero.s + (over ? rand(-4, 7) : rand(2, 13)) + go * 0.4, over ? hero.x + rand(-5, 5) : rand(-6, 6)); put(bits, PAPER, at.x, at.y + (over ? rand(1.4, 4.2) : rand(3.5, 6.5)), at.z, hero.v[0] * 0.8 + rand(-1, 1), rand(-1, 1), hero.v[2] * 0.8 + rand(-1, 1), rand(2.6, 3.8), rand(0.07, 0.11), 0, 2.6, 1.2, PAPERS[floor(random() * 7)], 1, at.y, at.sx, at.sz); } }

  /* ---------- weather near the road ---------- */
  let gull = 0, gullS = 0, gullX = 0, gullT = 9;
  function weather(dt, s, v) {
    const c = camera.position; if (map === 'neon') {
      if (inTunnel(s)) return; for (let n = some((calm ? 120 : 330) * dt * cover); n > 0; n--) { let ds = 2 + 26 * random() ** 1.5, x = rand(-9.5, 9.5); if (n % 4 === 0) for (const p of W.PUDDLES) { const d = W.wrap(p.s - s); if (d < 40) { ds = d + rand(-0.8, 0.8) * p.l; x = p.x + rand(-0.6, 0.6) * p.r; break; } } if (inTunnel(s + ds)) continue; on(s + ds, x);
        put(rain, RIPPLE, at.x, at.y + 0.015, at.z, -at.sx, 1, -at.sz, rand(0.25, 0.42), 0.02, rand(0.07, 0.15), 0, 0, WHITE, 0.55, at.y, at.sx, at.sz); if (random() < 0.45) for (let i = 0; i < 2; i++) put(rain, DROP, at.x, at.y + 0.02, at.z, rand(-0.7, 0.7), rand(0.9, 1.8), rand(-0.7, 0.7), 0.2, 0.007, 0, 13, 0.3, WETDROP, 0.7, at.y, at.sx, at.sz); }
      if (random() < dt * 2.2) { on(s + rand(16, 55), rand(-14, 14)); put(puffs, MIST, at.x, at.y + 0.8, at.z, rand(-0.3, 0.3), 0.05, rand(-0.3, 0.3), 5, 2.5, 3, 0, 0.5, SPRAY, 0.075, at.y, at.sx, at.sz); }
    } else if (map === 'frost') { // loose snow snakes over the road in the wind
      if (random() < dt * 7 * cover) { on(s + rand(9, 48), rand(-10, 4)); put(puffs, SNOW, at.x, at.y + 0.1, at.z, sky.wind[0] * 2, 0.1, sky.wind[2] * 2, rand(1.1, 1.9), 0.3, rand(0.8, 1.5), 0, 0.3, GROUND.snow.c, 0.16, at.y, at.sx, at.sz); }
    } else {
      if (random() < dt * 1.3) { on(s + rand(8, 34) + v * 0.6, rand(-11, 9)); put(bits, LEAF, at.x, at.y + rand(2.5, 6), at.z, rand(-0.5, 0.5), rand(-0.3, 0.4), rand(-0.5, 0.5), rand(4, 6.5), rand(0.07, 0.12), 0, 0.9, 1.4, LEAVES[floor(random() * 4)], 1, at.y, at.sx, at.sz); }
      if ((gullT -= dt) < 0) { gull = 1; gullT = rand(9, 18); gullS = s + v * 1.4 + rand(14, 26); gullX = -12; } // the shadow of a gull crosses the road
      if (gull) { gullX += dt * 7.5; if (gullX > 12) gull = 0; else for (let i = 0; i < 2; i++) { const x = gullX - i * 2.6; if (abs(x) > 10.4) continue; on(gullS + i * 2.2 + gullX * 0.25, x); put(live, GULL, at.x, at.y + 0.03, at.z, -at.sx, 1, -at.sz, 1, 0.85 + 0.1 * sin(now * 5 + i), 0, Math.atan2(W.track(gullS).tx, -W.track(gullS).tz), 0, WHITE, 0.34 * clamp((10.4 - abs(x)) * 0.8, 0, 1), at.y, at.sx, at.sz); } }
    }
  }

  /* ---------- each frame ---------- */
  const camP = v3(), camW = v3(), ahead = v3(); let camOn = false, rushing = 0, flamesN = 0;
  function clear() { for (const p of [puffs, bits, lights, rain, live, marks]) p.wipe(); now = 0; shell.fill(0); party = 0; camOn = false; rushing = 0; flamesN = 0; flame.visible = false; gull = 0; for (const o of own) { o.stage = 0; o.was = ''; o.boost = 0; for (const w of o.wheels) w.on = false; } for (const b of board) b.life = 0; planks.visible = boardsOn = false; }
  function pipe(x, y, z, k, len, wide, c, seed) { const i = flamesN++ * 12, d = flameD; if (i >= d.length) { flamesN--; return; } d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = len; d[i + 4] = k.Z[0] * 1 - k.v[0] * 0.004; d[i + 5] = k.Z[1] + 0.04; d[i + 6] = k.Z[2] - k.v[2] * 0.004; d[i + 7] = wide; d[i + 8] = c[0] * 0.2; d[i + 9] = c[1] * 0.2; d[i + 10] = c[2] * 0.2; d[i + 11] = seed; }

  function update(dt, { race: r, seats, eyes = false, mode = 'play', height } = {}) {
    if (!map) setMap(W.ID); now += dt; race = r; over = mode === 'over'; u.now.value = now;
    if (!sun || !sun.parent) { sun = null; for (const o of scene.children) if (o.isDirectionalLight && o.castShadow) { sun = o; break; } }
    const shade = sun && sun.shadow.map && sun.shadow.map.depthTexture; if (shade && shade.compareFunction) { u.tShade.value = shade; u.shadeM.value = sun.shadow.matrix; u.shadeOn.value = 1; } else { u.tShade.value = null; u.shadeOn.value = 0; }
    if (scene.fog) { u.fogColor.value.copy(scene.fog.color); u.fogNear.value = scene.fog.near; u.fogFar.value = scene.fog.far; }
    camera.updateMatrixWorld(); const c = camera.position; if (camOn && dt > 0) { camW.subVectors(c, camP).divideScalar(dt); if (camW.length() > 60) camW.set(0, 0, 0); u.camV.value.lerp(camW, 1 - exp(-dt * 20)); } else u.camV.value.set(0, 0, 0); camP.copy(c); camOn = true;
    u.px.value = 2 / (camera.projectionMatrix.elements[5] * (height || renderer.domElement.height || 900));
    live.i = live.from = live.most = 0; live.till = -1; flamesN = 0;
    const me = hero = r ? r.me : null; if (me && !eyes) u.mine.value.set(me.p[0], me.p[1] + 0.35, me.p[2]); else u.mine.value.set(0, -999, 0); if (seats && seats[0] && seats[0].meshes && seats[0].meshes.flames) seats[0].meshes.flames.material.visible = false; // one material for all six: these flames replace it

    if (r) for (let i = 0; i < r.karts.length; i++) {
      const k = r.karts[i], o = own[i], mine = k === me, far = hypot(k.p[0] - c.x, k.p[2] - c.z); if (far > 100) { for (const w of o.wheels) w.on = false; o.stage = 0; continue; }
      const lod = clamp(1.25 - far / 85, 0.25, 1), st = k.slide ? stageOf(k) : 0, v = k.v;
      if (st > o.stage) { const col = STAGE[st]; for (let j = 2; j < 4; j++) { const w = k.wheels[j]; if (!w.point || !w.g) continue; const sx = -w.g.n[0] / w.g.n[1], sz = -w.g.n[2] / w.g.n[1], P = foot(k, w); burst(9 + st * 3, P[0], P[1] + 0.1, P[2], 3.5, col, 0.024, w.g.h, sx, sz, v[0] * 0.8, 1.6, v[2] * 0.8); put(lights, GLINT, P[0], P[1] + 0.2, P[2], v[0], 0, v[2], 0.3, 0.6, 0, 0, 0.12, col, 1, -99, 0, 0); } }
      o.stage = st; for (let j = 0; j < 4; j++) wheel(k, o, j, dt, lod, mine);
      // into a puddle: when nobody tells us, we notice
      const w = k.wheels[2], wet = w.touch && w.g && kindOf(w) === 'water'; if (wet && !o.wet && k.speed > 5 && k.wet === undefined) { const g = w.g; splash(k, clamp(k.speed / 26, 0.25, 0.8), g.h, -g.n[0] / g.n[1], -g.n[2] / g.n[1]); } o.wet = wet ? 1 : max(0, o.wet - dt * 4);
      // turbo flames
      const want = k.turbo > 0 ? 0.35 + 0.65 * (k.kick || 1) : 0; o.boost += (want - o.boost) * (1 - exp(-dt * (want > o.boost ? 22 : 9))); if (!(k.turbo > 0) && o.boost < 0.05) { o.boost = 0; o.tone = ORANGE; }
      if (o.boost > 0.02) { const seat = seats && seats[i], back = seat && seat.meshes && seat.meshes.flames ? seat.meshes.flames.position.z : 0.98, X = k.X, Y = k.Y, Z = k.Z, b = o.boost, f = 0.88 + 0.12 * sin(now * 53 + i) + 0.09 * sin(now * 87 + i * 3); let mx = 0, my = 0, mz = 0;
        for (let sd = -1; sd < 2; sd += 2) { const x = k.p[0] + X[0] * sd * 0.25 + Y[0] * 0.2 + Z[0] * back, y = k.p[1] + X[1] * sd * 0.25 + Y[1] * 0.2 + Z[1] * back, z = k.p[2] + X[2] * sd * 0.25 + Y[2] * 0.2 + Z[2] * back; mx += x / 2; my += y / 2; mz += z / 2;
          pipe(x, y, z, k, 1.4 * b * f, 0.14 * (0.6 + 0.4 * b), o.tone, i + sd * 0.3); pipe(x, y, z, k, 0.85 * b * f, 0.095 * (0.6 + 0.4 * b), HOT, i + sd * 0.7 + 3); if (random() < 26 * b * lod * dt) put(lights, SPARK, x, y, z, v[0] * 0.6 + Z[0] * 3 + rand(-0.6, 0.6), rand(-0.2, 1.2), v[2] * 0.6 + Z[2] * 3 + rand(-0.6, 0.6), rand(0.2, 0.5), 0.015, 0, 4, 1, o.tone, 1, y - 0.6, 0, 0); }
        const g = k.wheels[2].g, h = g ? g.h : my - 0.66; put(live, GLOW, mx + Z[0] * 0.25, my, mz + Z[2] * 0.25, 0, 0, 0, 1, 0.32 * b * f, 0, 0, 0.12, o.tone, 0.16, h, 0, 0); if (k.air < 0.4 && g) { const sx = -g.n[0] / g.n[1], sz = -g.n[2] / g.n[1], gx = mx + Z[0] * 0.5, gz = mz + Z[2] * 0.5; put(live, POOL, gx, h + 0.03 + sx * Z[0] * 0.5 + sz * Z[2] * 0.5, gz, -sx, 1, -sz, 1, 1.5 * b * f, 0, 0, 0, o.tone, 0.13, h, sx, sz); } }
      if (k.draft > 0.45) for (let n = some((k.draft - 0.35) * 62 * lod * dt); n > 0; n--) airLine(k, dt, 0.16 + 0.2 * k.draft);
      if (k.trick > 0) for (let n = some(85 * lod * dt); n > 0; n--) { const late = random() * dt, sd = rand(-0.6, 0.6); put(lights, n % 3 ? SPARK : GLINT, k.p[0] + k.X[0] * sd - v[0] * late, k.p[1] + k.X[1] * sd - 0.1, k.p[2] + k.X[2] * sd - v[2] * late, v[0] * 0.5 + rand(-1, 1), v[1] * 0.5 + rand(-1, 1), v[2] * 0.5 + rand(-1, 1), rand(0.35, 0.7), n % 3 ? 0.022 : 0.2, 0, 2.5, 1.2, RAINBOW[floor(now * 9 + random() * 2) % 7], 0.9, -99, 0, 0, late); }
      if (k.spinT > 0) { if (random() < dt * 14) { const a = now * 9 + random(); put(lights, GLINT, k.p[0] + cos(a) * 0.6, k.p[1] + 1.35, k.p[2] + sin(a) * 0.6, v[0], 0.2, v[2], 0.4, 0.22, 0, 0, 0.12, GOLD, 0.9, -99, 0, 0); } }
    }
    if (r && r.shots) for (let i = 0; i < r.shots.length; i++) { const q = r.shots[i]; on(q.s, q.x); if (hypot(at.x - c.x, at.z - c.z) > 100) continue; const { x, y, z, sx, sz } = at; for (let n = some(40 * dt); n > 0; n--) put(puffs, SMOKE, x + rand(-0.1, 0.1), y + 0.4, z + rand(-0.1, 0.1), rand(-0.5, 0.5), rand(0, 0.8), rand(-0.5, 0.5), rand(0.35, 0.6), 0.12, 0.45, -0.5, 2, SMOKES[1], 0.45, y, sx, sz); if (random() < 30 * dt) put(lights, SPARK, x, y + 0.45, z, rand(-2, 2), rand(0, 2), rand(-2, 2), 0.4, 0.02, 0, 7, 1, GOLD, 1, y, sx, sz); put(live, POOL, x, y + 0.03, z, -sx, 1, -sz, 1, 0.9, 0, 0, 0, GOLD, 0.12, y, sx, sz); }
    if (me && dt > 0) weather(dt, me.s, gone(me.speed)); shells(); confetti(dt);

    // the air
    const roof = map === 'neon' ? inTunnel(me ? me.s : 0) : map === 'frost' && me ? (W.ZONES[1] ? W.within(me.s, W.ZONES[1].a + 4, W.ZONES[1].b - 2) : false) : false; cover += ((roof ? 0 : 1) - cover) * (1 - exp(-dt * (roof ? 7 : 4)));
    skyU.amount.value = sky.amount * cover * (calm ? 0.7 : 1); air.visible = cover > 0.02; camera.getWorldDirection(ahead); skyU.mid.value.copy(c).addScaledVector(ahead, sky.box[0] * 0.3);
    const fast = !calm && me && mode === 'play' ? clamp((me.speed - 23) / 11, 0, 1) * 0.6 + (me.turbo > 0 ? 0.4 * (me.kick || 0) : 0) : 0; rushing += (min(1, fast) - rushing) * (1 - exp(-dt * 5)); rush.visible = rushing > 0.03; rushU.amount.value = rushing * 0.42; rushU.aspect.value = camera.aspect;

    if (boardsOn) { boardsOn = false; for (let i = 0; i < BOARDS; i++) { const b = board[i]; if (b.life <= 0) continue; b.life -= dt; if (b.life <= 0) { planks.setMatrixAt(i, NONE); boardsOn = true; continue; } boardsOn = true; b.v.y -= 15 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < b.floor) { b.p.y = b.floor; b.v.y *= -0.4; b.v.x *= 0.7; b.v.z *= 0.7; b.w.multiplyScalar(0.6); } b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt; planks.setMatrixAt(i, M.compose(b.p, Q.setFromEuler(b.r), S.setScalar(min(1, b.life * 2)))); } planks.instanceMatrix.needsUpdate = true; } planks.visible = boardsOn;
    flame.visible = flamesN > 0; if (flamesN) { flame.geometry.instanceCount = flamesN; flameB.addUpdateRange(0, flamesN * 12); flameB.needsUpdate = true; }
    puffs.send(); bits.send(); lights.send(); rain.send(); marks.send(); live.o.visible = live.i > 0; if (live.i) { live.b.addUpdateRange(0, live.i * FLOATS); live.b.needsUpdate = true; live.g.instanceCount = live.i; live.fresh = 0; }
  }
  return { setMap, update, event, fireworks, clear, meshes };
}
