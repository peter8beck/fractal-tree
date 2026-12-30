'use strict';
const $=s=>document.querySelector(s);
const canvas=$('#canvas');
const defaults={geometry:1,trailDuration:.8,fiberLength:.12,shape:3,sphereSurface:0,palette:0,prismMode:1,speedWarm:1.3,depthNear:"#ffffff",depthFar:"#000000",auto:true,turbulence:1.2,frequency:1.5,speed:0.85,attraction:2.2,swirl:0.7,gravity:0,damping:1.8,count:120000,size:4.3,opacity:0.68,sphereRadius:1.75,squareSize:3.5,squareRoundness:.25,cursorMode:1,cursorRadius:1.4,cursorStrength:8};
const P={...defaults,shape:2,cursorRadius:1.95,cursorStrength:5.5};
const palettes=[
 {name:'Prism',colors:['#2a1e57','#3ab5c8','#ff8c63','#fff2c9']},
 {name:'Карта глубины',colors:['#000000','#555555','#aaaaaa','#ffffff']}
];
const speedPalette=['#102046','#2558ab','#3ab5c8','#ff8c63'];
const shapeScale=()=>P.shape===3?P.sphereRadius/1.75:P.shape===4?P.squareSize/3.5:1;
let pause=false,yaw=-.36,pitch=.54,zoom=1,resetRequested=true;
const cursor={inside:false,x:0,y:0,force:0,position:[0,0,0],radius:1.4};
function trackCursor(e){cursor.x=e.clientX;cursor.y=e.clientY;cursor.inside=true;}
canvas.onpointerenter=e=>{if(e.pointerType!=='touch')trackCursor(e)};
canvas.onpointerleave=()=>{cursor.inside=false};
canvas.onpointerdown=canvas.onpointermove=trackCursor;
canvas.onpointerup=e=>{if(e.pointerType!=='mouse')cursor.inside=false};
canvas.onpointercancel=()=>{cursor.inside=false};
window.addEventListener('blur',()=>{cursor.inside=false;cursor.force=0});
function updateCursor(dt,aspect,fit,offsetX,offsetY){
 const scale=shapeScale();
 cursor.radius=P.cursorRadius/scale;
 const enabled=cursor.inside&&P.cursorMode!==0;
 let target=enabled?(P.cursorMode===1?1:-1)*P.cursorStrength/scale:0;
 const blend=1-Math.exp(-dt*16);
 if(enabled){
  // Inverse perspective at the central depth plane, then inverse orbit camera.
  const bounds=canvas.getBoundingClientRect();
  const sx=2*(cursor.x-bounds.left)/Math.max(1,bounds.width)-1;
  const sy=1-2*(cursor.y-bounds.top)/Math.max(1,bounds.height);
  const vx=(sx-offsetX)*5.6*aspect/Math.max(.01,2.45*zoom*fit);
  const vy=(sy-offsetY)*5.6/Math.max(.01,2.45*zoom*fit);
  const cy=Math.cos(yaw),syaw=Math.sin(yaw),cx=Math.cos(pitch),sp=Math.sin(pitch);
  const z=-sp*vy;
  let point=[(cy*vx-syaw*z)/scale,cx*vy/scale,(syaw*vx+cy*z)/scale];
  const follow=Math.abs(cursor.force)<.001?1:1-Math.exp(-dt*30);
  cursor.position=cursor.position.map((v,i)=>v+(point[i]-v)*follow);
 }
 cursor.force+=(target-cursor.force)*blend;
 if(Math.abs(cursor.force)<.001)cursor.force=0;
}
const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:true,stencil:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
function fail(e){$('#error').textContent='WebGL 2 не запустился.\n'+e;$('#error').classList.remove('hidden')}
const COMMON=`
precision highp float;
float hash(float n){return fract(sin(n*127.1+311.7)*43758.5453);}
float rand(float id,float k){return hash(id*.012371+k*17.23);}
const float SPHERE_RADIUS=1.75;
const float CUBE_HALF=1.75;
// Rounded cube = Minkowski sum of an inner cube and a ball.
vec3 cubeCore(vec3 p,float roundness){
 float inner=CUBE_HALF*(1.-clamp(roundness,0.,1.));
 return clamp(p,vec3(-inner),vec3(inner));
}
bool cubeContains(vec3 p,float roundness){
 float r=CUBE_HALF*clamp(roundness,0.,1.);
 return length(p-cubeCore(p,roundness))<=r+1e-6;
}
vec3 cubeConstrain(vec3 p,float roundness,out vec3 outward){
 float r=CUBE_HALF*clamp(roundness,0.,1.);
 vec3 c=cubeCore(p,roundness),delta=p-c;float d=length(delta);
 outward=vec3(0.);
 if(d>r&&d>1e-8){outward=delta/d;return c+outward*r;}
 return p;
}
float projectedDepth(float depth){
 const float n=.5,f=30.;
 return (f+n)/(f-n)-2.*f*n/((f-n)*max(.0001,depth));
}
float sphereRand(uint id,uint seed){
 uint x=id*747796405u+seed*2891336453u+277803737u;
 x=((x>>((x>>28u)+4u))^x)*277803737u;
 x=(x>>22u)^x;
 return float(x>>8u)*(1./16777216.);
}
vec3 target(float id, float t, int shape,float roundness){
 if(shape==4){
  uint i=uint(id);
  // Uniform volume sampling, including the rounded corner regions.
  for(int j=0;j<24;j++){
   uint seed=31u+uint(j)*3u;
   vec3 q=(vec3(sphereRand(i,seed),sphereRand(i,seed+1u),sphereRand(i,seed+2u))*2.-1.)*CUBE_HALF;
   if(cubeContains(q,roundness))return q;
  }
  return vec3(0.);
 }
 if(shape==3){
  // Uniform sampling throughout a solid ball, not on its shell.
  uint i=uint(id);
  float azimuth=sphereRand(i,1u)*6.2831853;
  float z=sphereRand(i,2u)*2.-1.;
  float r=SPHERE_RADIUS*pow(sphereRand(i,3u),1./3.);
  float xy=sqrt(max(0.,1.-z*z));
  return r*vec3(xy*cos(azimuth),z,xy*sin(azimuth));
 }
  float a=rand(id,1.)*6.2831853, b=rand(id,2.)*2.-1., c=rand(id,3.)*2.-1.;
  float twist=a*2.0+0.45*sin(a*3.0+t*.28);
  float width=.73+0.25*sin(a*3.+.7);
  float w=b*width;
  float thickness=c*.16*(.35+.65*(1.-abs(b)));
  float q=t*.15;
  if(shape==1){
    float u=rand(id,4.)*2.-1.;
    float s=sqrt(max(0.,1.-u*u));
    float r=1.08+.55*sin(a*5.+u*4.+q)+.22*cos(u*8.-a*3.);
    r+=b*.38; 
    return vec3(r*s*cos(a),r*u,r*s*sin(a)) + c*.12*vec3(cos(a),sin(a*2.),sin(a));
  }
  if(shape==2){
    float x=(rand(id,1.)-.5)*4.2;
    float z=b*1.34;
    float y=.62*sin(x*2.2+z*1.7+q)+.30*cos(z*4.2-x*2.)+.28*c;
    return vec3(x,y+.10*sin(x*4.+z*2.),z+.15*sin(x*3.+q));
  }
  float r=1.26+.20*cos(a*3.+q)+w*cos(twist)+thickness*sin(twist);
  vec3 p=vec3(r*cos(a),w*sin(twist)+.29*sin(a*2.-q)+thickness*cos(twist),r*sin(a));
  p.x*=1.13;
  p.y+=.17*sin(a*4.+q);
  return p;
}
// Exact curl of a smooth trigonometric vector potential. Each octave is divergence-free.
vec3 curlField(vec3 p,float t){
  vec3 a=vec3(1.1,1.7,1.3),b=vec3(1.5,1.2,1.9);
  vec3 s=p*a+vec3(t*.21,-t*.17,t*.14);
  vec3 q=p*b+vec3(-t*.19,t*.12,t*.16);
  // A=(sin(s.y)+cos(q.z),sin(s.z)+cos(q.x),sin(s.x)+cos(q.y))
  return vec3(-b.y*sin(q.y)-a.z*cos(s.z),-b.z*sin(q.z)-a.x*cos(s.x),-b.x*sin(q.x)-a.y*cos(s.y));
}
`;
const updateVS=`#version 300 es
${COMMON}
layout(location=0) in vec3 position;
layout(location=1) in vec3 velocity;
uniform float uTime,uDelta,uTurb,uFreq,uAttract,uSwirl,uGravity,uDamp;
uniform int uShape,uReset,uSphereSurface;uniform float uCubeRoundness;
uniform vec3 uCursor;uniform float uCursorRadius,uCursorForce;
out vec3 nextPosition;
out vec3 nextVelocity;
void main(){
 float id=float(gl_VertexID);
 vec3 anchor=target(id,uTime,uShape,uCubeRoundness);
 bool surface=uShape==3&&uSphereSurface==1;
 if(surface)anchor=SPHERE_RADIUS*(length(anchor)>1e-6?normalize(anchor):vec3(0.,1.,0.));
 vec3 p=position,v=velocity;
 if(uReset==1||length(p)>9.||any(isnan(p))){p=anchor;v=vec3(0.);}
 else {
  vec3 field=curlField(p*uFreq,uTime) *.52+curlField(p*uFreq*2.13+vec3(7.2,1.4,4.9),uTime*.79)*.23+curlField(p*uFreq*4.33,uTime*.51)*.09;
  vec3 swirl=vec3(-p.z,.26*sin(p.x*2.1+uTime*.3),p.x);
  vec3 force=(anchor-p)*uAttract+field*uTurb+swirl*uSwirl+vec3(0.,-uGravity,0.);
  if(abs(uCursorForce)>.001){
   vec3 delta=uCursor-p;
   float distance=length(delta);
   float radius=max(.001,uCursorRadius);
   float influence=1.-smoothstep(0.,radius,distance);
   // Soft centre and compact radial falloff. Negative force repels.
   force+=delta/max(distance,radius*.10)*uCursorForce*influence;
  }
  if(uShape==4){
   // Three-dimensional motion with an impermeable rounded boundary.
   v=(v+force*uDelta)*exp(-uDamp*uDelta);
   p+=v*uDelta;
   vec3 normal;
   p=cubeConstrain(p,uCubeRoundness,normal);
   v-=normal*max(0.,dot(v,normal))*1.35;
  }else if(surface){
   vec3 n=length(p)>1e-6?normalize(p):normalize(anchor);
   // All forces, including the cursor and gravity, are tangent to the sphere.
   v-=n*dot(v,n);force-=n*dot(force,n);
   v=(v+force*uDelta)*exp(-uDamp*uDelta);
   float speed=length(v);
   if(speed>1e-7){
    // Exact spherical step and parallel transport of the tangent velocity.
    vec3 dir=v/speed;
    float angle=speed*uDelta/SPHERE_RADIUS;
    vec3 nextN=normalize(n*cos(angle)+dir*sin(angle));
    vec3 nextDir=dir*cos(angle)-n*sin(angle);
    p=SPHERE_RADIUS*nextN;
    v=speed*normalize(nextDir-nextN*dot(nextN,nextDir));
   }else{p=SPHERE_RADIUS*n;v=vec3(0.);}
  }else{
   if(uShape==3){
    float r=length(p);
    if(r>SPHERE_RADIUS*.82){
     vec3 n=p/max(r,.0001);
     float wall=smoothstep(SPHERE_RADIUS*.82,SPHERE_RADIUS,r);
     force-=n*wall*max(0.,dot(v,n))*10.;
    }
   }
   v=(v+force*uDelta)*exp(-uDamp*uDelta);
   p+=v*uDelta;
   if(uShape==3){
    float r=length(p);
    if(r>SPHERE_RADIUS){
     vec3 n=p/r;
     p=n*max(SPHERE_RADIUS*.75,SPHERE_RADIUS-(r-SPHERE_RADIUS));
     float outward=max(0.,dot(v,n));
     v-=n*outward*1.35;
    }
   }
  }
 }
 nextPosition=p;nextVelocity=v;gl_Position=vec4(0.,0.,0.,1.);
}`;
const updateFS=`#version 300 es
precision mediump float;
out vec4 color; void main(){color=vec4(0.);}`;
const renderVS=`#version 300 es
${COMMON}
layout(location=0) in vec3 position;
layout(location=1) in vec3 velocity;
uniform float uYaw,uPitch,uAspect,uZoom,uSize,uDpr,uOffsetX,uOffsetY,uTime,uSphereScale;
uniform vec3 uC0,uC1,uC2,uC3;uniform int uPrismMode;uniform float uColorSpeed;uniform highp int uDepthMap;
out vec3 vColor;out float vAlpha;out float vDepth;
void main(){
 float id=float(gl_VertexID);vec3 p=position*uSphereScale;
 float cy=cos(uYaw),sy=sin(uYaw),cx=cos(uPitch),sx=sin(uPitch);
 vec3 view=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
 view=vec3(view.x,cx*view.y-sx*view.z,sx*view.y+cx*view.z);
 float depth=5.6-view.z;vDepth=depth;float focal=2.45*uZoom;
 gl_Position=vec4((view.x*focal/uAspect+uOffsetX*depth),(view.y*focal+uOffsetY*depth),uDepthMap==1?projectedDepth(depth)*depth:0.,depth);
 float r=rand(id,5.);
 float hue=clamp(.5+.24*sin(p.x*2.1+p.y*1.25+uTime*.11)+.19*cos(p.z*2.4-p.y*2.2)+.13*(rand(id,2.)-.5),0.,.999);
 if(uPrismMode==1)hue=clamp(length(velocity)*uColorSpeed,0.,1.);
 vec3 col=hue<.33?mix(uC0,uC1,hue*3.):hue<.67?mix(uC1,uC2,(hue-.33)*3.):mix(uC2,uC3,(hue-.67)*3.);
 float light=.65+.35*smoothstep(-1.3,1.5,view.z)+.12*min(length(velocity),2.);
 vColor=col*light*(.72+.45*r);
 vAlpha=(.45+.55*r)*(.6+.4*smoothstep(-1.8,1.5,view.z));
 gl_PointSize=clamp(uSize*uDpr*(5.6/depth)*(.62+.8*r),.6,12.*max(1.,uSize/4.));
}`;
const fiberVS=`#version 300 es
${COMMON}
layout(location=0) in vec3 position;
layout(location=1) in vec3 velocity;
layout(location=2) in vec2 corner;
uniform float uYaw,uPitch,uAspect,uZoom,uSize,uDpr,uOffsetX,uOffsetY,uTime,uFiberLength,uHeight,uSphereScale;
uniform vec3 uC0,uC1,uC2,uC3;uniform int uPrismMode;uniform float uColorSpeed;uniform highp int uDepthMap;uniform int uShape;uniform float uCubeRoundness;
out vec3 vColor;out float vAlpha;out vec2 vUV;out float vDepth;
vec3 camera(vec3 p,float cy,float sy,float cx,float sx){
 vec3 v=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
 return vec3(v.x,cx*v.y-sx*v.z,sx*v.y+cx*v.z);
}
vec2 project(vec3 p){
 float d=max(0.5,5.6-p.z);
 return vec2(p.x/uAspect,p.y)*(2.45*uZoom/d)+vec2(uOffsetX,uOffsetY);
}
void main(){
 float id=float(gl_InstanceID);vec3 p=position*uSphereScale;
 float cy=cos(uYaw),sy=sin(uYaw),cx=cos(uPitch),sx=sin(uPitch);
 vec3 view=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
 view=vec3(view.x,cx*view.y-sx*view.z,sx*view.y+cx*view.z);
 float depth=5.6-view.z;vDepth=depth;float focal=2.45*uZoom;
 gl_Position=vec4((view.x*focal/uAspect+uOffsetX*depth),(view.y*focal+uOffsetY*depth),uDepthMap==1?projectedDepth(depth)*depth:0.,depth);
 float r=rand(id,5.);
 float hue=clamp(.5+.24*sin(p.x*2.1+p.y*1.25+uTime*.11)+.19*cos(p.z*2.4-p.y*2.2)+.13*(rand(id,2.)-.5),0.,.999);
 if(uPrismMode==1)hue=clamp(length(velocity)*uColorSpeed,0.,1.);
 vec3 col=hue<.33?mix(uC0,uC1,hue*3.):hue<.67?mix(uC1,uC2,(hue-.33)*3.):mix(uC2,uC3,(hue-.67)*3.);
 float light=.65+.35*smoothstep(-1.3,1.5,view.z)+.12*min(length(velocity),2.);
 vColor=col*light*(.72+.45*r);
 vAlpha=(.45+.55*r)*(.6+.4*smoothstep(-1.8,1.5,view.z));
 // Build one camera-facing strip per particle, aligned to its world-space velocity.
 vec3 v=velocity;
 if(length(v)<.02) v=curlField(p*1.5,uTime);
 vec3 direction=normalize(v+vec3(.0001,.0002,.0003));
 float len=uFiberLength*(.55+.90*r);
 vec3 headP=p+direction*len*.5,tailP=p-direction*len*.5;
 if(uShape==4){
  vec3 n;float scale=max(.001,uSphereScale);
  headP=cubeConstrain(headP/scale,uCubeRoundness,n)*scale;
  tailP=cubeConstrain(tailP/scale,uCubeRoundness,n)*scale;
 }
 vec2 head=project(camera(headP,cy,sy,cx,sx));
 vec2 tail=project(camera(tailP,cy,sy,cx,sx));
 vec2 delta=(head-tail)*vec2(uAspect,1.);
 float dl=length(delta);
 vec2 axis=dl>.00001?delta/dl:vec2(1.,0.);
 vec2 center=(head+tail)*.5;
 float width=clamp(uSize*uDpr*5.6/max(.5,depth)*(.60+.65*r),.6,10.*max(1.,uSize/4.))*2./uHeight;
 float along=max(dl,width*1.6);
 float end=corner.x;
 float side=corner.y;
 vec2 offset=(axis*(end-.5)*along+vec2(-axis.y,axis.x)*side*width*.55)/vec2(uAspect,1.);
 gl_Position=vec4(center+offset,uDepthMap==1?projectedDepth(depth):0.,1.);
 vUV=vec2(end,side);
 vAlpha*=.76;
 if(depth<.5) gl_Position=vec4(2.,2.,0.,1.);
}`;
const fiberFS=`#version 300 es
precision highp float;
in vec3 vColor;in float vAlpha;in vec2 vUV;uniform float uOpacity;layout(location=0) out vec4 color;
in float vDepth;uniform highp int uDepthMap;uniform float uDepthSpan;uniform vec3 uDepthNear,uDepthFar;
vec4 depthColor(){
 float gray=clamp(.5+(5.6-vDepth)/(2.*max(.01,uDepthSpan)),0.,1.);
 return vec4(mix(uDepthFar,uDepthNear,gray)*uOpacity,1.);
}

void main(){
 float taper=.18+.82*pow(max(0.,sin(vUV.x*3.14159265)),.43);
 float across=abs(vUV.y)/taper;
 float edge=1.-smoothstep(.25,1.,across);
 float tip=smoothstep(0.,.12,vUV.x)*(1.-smoothstep(.90,1.,vUV.x));
 if(uDepthMap==1){if(edge*tip<.5)discard;color=depthColor();return;}
 float spec=exp(-pow((vUV.y+.22)*3.,2.));
 vec3 c=vColor*(.82+.28*spec)+vec3(.04)*spec;
 color=vec4(c,edge*tip*vAlpha*uOpacity);

}`;
const trailCommon=`#version 300 es
${COMMON}
layout(location=0) in vec3 position;
layout(location=1) in vec3 velocity;
layout(location=2) in vec2 corner;
layout(location=3) in vec3 hist1;
layout(location=4) in vec3 hist2;
layout(location=5) in vec3 hist3;
layout(location=6) in vec3 hist4;
layout(location=7) in vec3 hist5;
layout(location=8) in vec3 hist6;
layout(location=9) in vec3 hist7;
uniform float uYaw,uPitch,uAspect,uZoom,uSize,uDpr,uOffsetX,uOffsetY,uTime,uHeight,uTrailPhase,uSphereScale;
uniform int uShape,uSphereSurface;uniform float uCubeRoundness;
uniform vec3 uC0,uC1,uC2,uC3;uniform int uPrismMode;uniform float uColorSpeed;uniform highp int uDepthMap;
out vec3 vColor;out float vAlpha;out float vSide;out float vAge;out float vDepth;
vec3 historySample(int i){
 if(i<=0)return position;
 if(i==1)return hist1;
 if(i==2)return hist2;
 if(i==3)return hist3;
 if(i==4)return hist4;
 if(i==5)return hist5;
 if(i==6)return hist6;
 return hist7;
}
// At each fixed history sample, shift the buffer indices while interpolating
// both sides of the boundary. No discrete spatial jump when the ring advances.
vec3 sampleHistory(int i){
 if(i<=0)return position*uSphereScale;
 return mix(historySample(i+1),historySample(i),uTrailPhase)*uSphereScale;
}
vec3 camera(vec3 p,float cy,float sy,float cx,float sx){
 vec3 v=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
 return vec3(v.x,cx*v.y-sx*v.z,sx*v.y+cx*v.z);
}
vec2 project(vec3 p){
 float d=max(.5,5.6-p.z);
 return vec2(p.x/uAspect,p.y)*(2.45*uZoom/d)+vec2(uOffsetX,uOffsetY);
}
// Catmull-Rom through the original history samples. The analytic tangent
// keeps the trail's tangent smooth through each spline join.
void sampleSpline(float index,out vec3 p,out vec3 tangent){
 int i=min(5,int(floor(index)));
 float f=index-float(i);
 vec3 b=sampleHistory(i),c=sampleHistory(i+1);
 vec3 a=i==0?2.*b-c:sampleHistory(i-1);
 vec3 d=i==5?2.*c-b:sampleHistory(i+2);
 vec3 m0=.5*(c-a),m1=.5*(d-b);
 vec3 q=3.*(c-b)-2.*m0-m1;
 vec3 r=2.*(b-c)+m0+m1;
 p=b+f*(m0+f*(q+f*r));
 tangent=m0+f*(2.*q+f*3.*r);
 if(dot(tangent,tangent)<1e-12)tangent=c-b;
 if(uShape==3){
  float radius=length(p);
  if(radius>SPHERE_RADIUS*uSphereScale||(uSphereSurface==1&&radius>1e-6)){
   vec3 n=p/radius;
   p=n*(SPHERE_RADIUS*uSphereScale);
   tangent-=n*dot(n,tangent);
  }
 }else if(uShape==4){
  vec3 normal; p=cubeConstrain(p/max(.001,uSphereScale),uCubeRoundness,normal)*uSphereScale;
  tangent-=normal*dot(normal,tangent);
 }
}
`;
const trailVS=trailCommon+`
void main(){
 float age=corner.x/6.;
 float cy=cos(uYaw),sy=sin(uYaw),cx=cos(uPitch),sx=sin(uPitch);
 vec3 p,tangent;
 sampleSpline(corner.x,p,tangent);
 vec3 view=camera(p,cy,sy,cx,sx);
 vec2 center=project(view);
 vec3 viewTangent=camera(tangent,cy,sy,cx,sx);
 float projectionDepth=max(.5,5.6-view.z);
 vec2 delta=-(viewTangent.xy+view.xy*viewTangent.z/projectionDepth);
 float dl=length(delta);
 vec2 axis=dl>.000001?delta/dl:vec2(1.,0.);
 float r=rand(float(gl_InstanceID),5.);
 float depth=5.6-view.z;vDepth=depth;
 float width=clamp(uSize*uDpr*5.6/max(.5,depth)*(.60+.65*r),.6,10.*max(1.,uSize/4.))*2./uHeight;
 width*=mix(1.,.025,smoothstep(.13,1.,age));
 vec2 offset=vec2(-axis.y,axis.x)*corner.y*width*.6/vec2(uAspect,1.);
 gl_Position=vec4(center+offset,uDepthMap==1?projectedDepth(depth):0.,1.);
 if(depth<.5)gl_Position=vec4(2.,2.,0.,1.);
 float hue=clamp(.5+.24*sin(p.x*2.1+p.y*1.25+uTime*.11)+.19*cos(p.z*2.4-p.y*2.2)+.13*(rand(float(gl_InstanceID),2.)-.5),0.,.999);
 if(uPrismMode==1)hue=clamp(length(velocity)*uColorSpeed,0.,1.);
 vec3 col=hue<.33?mix(uC0,uC1,hue*3.):hue<.67?mix(uC1,uC2,(hue-.33)*3.):mix(uC2,uC3,(hue-.67)*3.);
 float light=.65+.35*smoothstep(-1.3,1.5,view.z)+.12*min(length(velocity),2.);
 vColor=col*light*(.72+.45*r);
 vAlpha=(.45+.55*r)*(.6+.4*smoothstep(-1.8,1.5,view.z));
 vSide=corner.y;vAge=age;
}`;
const trailFS=`#version 300 es
precision highp float;
in vec3 vColor;in float vAlpha;in float vSide;in float vAge;uniform float uOpacity;layout(location=0) out vec4 color;
in float vDepth;uniform highp int uDepthMap;uniform float uDepthSpan;uniform vec3 uDepthNear,uDepthFar;
vec4 depthColor(){
 float gray=clamp(.5+(5.6-vDepth)/(2.*max(.01,uDepthSpan)),0.,1.);
 return vec4(mix(uDepthFar,uDepthNear,gray)*uOpacity,1.);
}

void main(){
 float edge=1.-smoothstep(.15,1.,abs(vSide));
 if(uDepthMap==1){if(edge<.5)discard;color=depthColor();return;}
 color=vec4(vColor,edge*vAlpha*uOpacity*.62);

}`;
const renderFS=`#version 300 es
precision highp float;
in vec3 vColor;in float vAlpha;uniform float uOpacity;layout(location=0) out vec4 color;
in float vDepth;uniform highp int uDepthMap;uniform float uDepthSpan;uniform vec3 uDepthNear,uDepthFar;
vec4 depthColor(){
 float gray=clamp(.5+(5.6-vDepth)/(2.*max(.01,uDepthSpan)),0.,1.);
 return vec4(mix(uDepthFar,uDepthNear,gray)*uOpacity,1.);
}

void main(){float d=length(gl_PointCoord-.5)*2.;if(uDepthMap==1){if(d>1.)discard;color=depthColor();return;}float a=exp(-d*d*3.8)*(1.-smoothstep(.55,1.,d))*vAlpha*uOpacity; color=vec4(vColor,a);
}`;
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function program(v,f,tf){const p=gl.createProgram();const vs=shader(gl.VERTEX_SHADER,v),fs=shader(gl.FRAGMENT_SHADER,f);gl.attachShader(p,vs);gl.attachShader(p,fs);if(tf)gl.transformFeedbackVaryings(p,['nextPosition','nextVelocity'],gl.INTERLEAVED_ATTRIBS);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));gl.deleteShader(vs);gl.deleteShader(fs);return p}
function uniforms(prog,names){return Object.fromEntries(names.split(' ').map(k=>[k,gl.getUniformLocation(prog,k)]))}
const maxParticles=300000;
function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)}
// biOM_clock layout and minute transitions, measured in Helvetica.
(()=>{
  const drawingArea=$('#clock'),screenCtx=drawingArea.getContext('2d');
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let clockDigits=null,previousClockDigits=null,clockTransitionStart=0,pixelRatio=1;
  const clockFontUnits=1000,clockGlyphs={};
  const font=size=>`700 ${size}px Helvetica, "Helvetica Neue", Arial, sans-serif`;
  screenCtx.font=font(clockFontUnits);
  screenCtx.textAlign='center';
  for(const char of '0123456789:'){
    const m=screenCtx.measureText(char);
    clockGlyphs[char]={advance:m.width,bounds:[m.width/2-m.actualBoundingBoxLeft,-m.actualBoundingBoxDescent,m.width/2+m.actualBoundingBoxRight,m.actualBoundingBoxAscent]};
  }
  function drawClockGlyph(digit,x,baseline,scale){
    screenCtx.font=font(scale*clockFontUnits);
    screenCtx.textAlign='center';
    screenCtx.fillText(digit,x,baseline);
  }
  function smoothstep(value) {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  }
  function clockLayout(center,time='0440') {
    const areaWidth=drawingArea.clientWidth;
    const fontSize=Math.min(areaWidth*.27,drawingArea.clientHeight*.38);
    const scale=fontSize/clockFontUnits;
    const zero=clockGlyphs['0'].bounds;
    const baseline=center.y+(zero[1]+zero[3])*scale/2;
    const digitWidth=Math.max(...Array.from('0123456789',digit=>clockGlyphs[digit].advance))*scale;
    const stride=digitWidth-fontSize*.012;
    // Measure from the visible edges so narrow digits and wide windows keep the same gap.
    const colon=clockGlyphs[':'];
    const gap=fontSize*.09;
    const left=clockGlyphs[time[1]],right=clockGlyphs[time[2]];
    const hourX=center.x-gap+(colon.bounds[0]-colon.advance/2-left.bounds[2]+left.advance/2)*scale;
    const minuteX=center.x+gap+(colon.bounds[2]-colon.advance/2-right.bounds[0]+right.advance/2)*scale;
    const positions=[hourX-stride,hourX,minuteX,minuteX+stride];
    return {fontSize,scale,zero,baseline,digitWidth,positions};
  }
  function drawClock(center,now,foreground=true) {
    const hours=String(now.getHours()).padStart(2,'0');
    const minutes=String(now.getMinutes()).padStart(2,'0');
    const time=hours+minutes;
    const {fontSize,scale,zero,baseline,positions}=clockLayout(center,time);
    screenCtx.save();
    screenCtx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    screenCtx.fillStyle='#ffffff';
    if (!foreground) {
      const bounds=clockGlyphs[':'].bounds;
      const colonBaseline=center.y+(bounds[1]+bounds[3])*scale/2;
      drawClockGlyph(':',center.x,colonBaseline,scale);
      screenCtx.restore();
      return;
    }
    const timestamp=performance.now();
    if (clockDigits !== time) {
      previousClockDigits=clockDigits && now.getSeconds()<2 && !reducedMotion.matches ? clockDigits : null;
      clockDigits=time;
      clockTransitionStart=timestamp;
    }
    const progress=previousClockDigits ? smoothstep((timestamp-clockTransitionStart)/650) : 1;
    if (progress>=1) previousClockDigits=null;
    const previousPositions=previousClockDigits ? clockLayout(center,previousClockDigits).positions : positions;
    const travel=fontSize*.42;
    for (let i=0;i<clockDigits.length;i++) {
      const digit=clockDigits[i],previous=previousClockDigits?.[i];
      const x=previousPositions[i]+(positions[i]-previousPositions[i])*progress;
      if (previous && previous!==digit) {
        screenCtx.save();
        screenCtx.beginPath();
        screenCtx.rect(0,baseline-zero[3]*scale-3,drawingArea.clientWidth,
          (zero[3]-zero[1])*scale+6);
        screenCtx.clip();
        screenCtx.globalAlpha=1-progress;
        drawClockGlyph(previous,previousPositions[i],baseline-travel*progress,scale);
        screenCtx.globalAlpha=progress;
        drawClockGlyph(digit,positions[i],baseline+travel*(1-progress),scale);
        screenCtx.restore();
      } else drawClockGlyph(digit,x,baseline,scale);
    }
    screenCtx.restore();
  }

  let frame,timer;
  function paint(){
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    const w=drawingArea.clientWidth,h=drawingArea.clientHeight;
    pixelRatio=devicePixelRatio||1;
    const width=Math.round(w*pixelRatio),height=Math.round(h*pixelRatio);
    if(drawingArea.width!==width||drawingArea.height!==height){
      drawingArea.width=width; drawingArea.height=height;
    }
    screenCtx.clearRect(0,0,width,height);
    const center={x:w/2,y:h/2},now=new Date();
    drawClock(center,now,false);
    drawClock(center,now);
    drawingArea.setAttribute('aria-label',clockDigits.slice(0,2)+':'+clockDigits.slice(2));
    if(previousClockDigits) frame=requestAnimationFrame(paint);
    else timer=setTimeout(paint,60000-Date.now()%60000+10);
  }
  new ResizeObserver(paint).observe(drawingArea);
  document.addEventListener('visibilitychange',paint);
  paint();
})();
function start(){
 if(!gl)throw Error('Браузер или устройство не поддерживает WebGL 2.');
 const sim=program(updateVS,updateFS,true),draw=program(renderVS,renderFS),fiber=program(fiberVS,fiberFS),trail=program(trailVS,trailFS);
 const su=uniforms(sim,'uTime uDelta uTurb uFreq uAttract uSwirl uGravity uDamp uShape uReset uCursor uCursorRadius uCursorForce uSphereSurface uCubeRoundness');
 const du=uniforms(draw,'uYaw uPitch uAspect uZoom uSize uDpr uOffsetX uOffsetY uTime uOpacity uC0 uC1 uC2 uC3 uSphereScale uDepthMap uDepthSpan uDepthNear uDepthFar uPrismMode uColorSpeed');
 const fu=uniforms(fiber,'uYaw uPitch uAspect uZoom uSize uDpr uOffsetX uOffsetY uTime uOpacity uC0 uC1 uC2 uC3 uFiberLength uHeight uSphereScale uDepthMap uDepthSpan uDepthNear uDepthFar uPrismMode uColorSpeed uShape uCubeRoundness');
 const tu=uniforms(trail,'uYaw uPitch uAspect uZoom uSize uDpr uOffsetX uOffsetY uTime uOpacity uC0 uC1 uC2 uC3 uHeight uTrailPhase uShape uSphereScale uDepthMap uDepthSpan uDepthNear uDepthFar uPrismMode uColorSpeed uSphereSurface uCubeRoundness');
 const buffers=[],vaos=[],fiberVaos=[],trailVaos=[],history=[];
 const trailCorners=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,trailCorners);
 const trailSubdivisions=3,trailSections=6*trailSubdivisions+1;
 const strip=[];for(let j=0;j<trailSections;j++){const k=j/trailSubdivisions;strip.push(k,-1,k,1);}
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(strip),gl.STATIC_DRAW);
 const corners=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,corners);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,-1,0,1,1,-1,1,1]),gl.STATIC_DRAW);
 for(let i=0;i<2;i++){const buf=gl.createBuffer();buffers.push(buf);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,maxParticles*24,gl.DYNAMIC_COPY);const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);vaos.push(vao);
 const fvao=gl.createVertexArray();gl.bindVertexArray(fvao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.vertexAttribDivisor(0,1);
 gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);gl.vertexAttribDivisor(1,1);
 gl.bindBuffer(gl.ARRAY_BUFFER,corners);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,8,0);gl.vertexAttribDivisor(2,0);
 fiberVaos.push(fvao);
 const tvao=gl.createVertexArray();gl.bindVertexArray(tvao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.vertexAttribDivisor(0,1);
 gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);gl.vertexAttribDivisor(1,1);
 gl.bindBuffer(gl.ARRAY_BUFFER,trailCorners);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,8,0);
 trailVaos.push(tvao);
 }
 gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
 const feedback=gl.createTransformFeedback();let src=0,t=0,last=performance.now(),lastCount=0;
 let historyHead=0,historyTime=0,historyReady=false,historyPeriod=P.trailDuration/6;
 function copyHistory(index){
  gl.bindBuffer(gl.COPY_READ_BUFFER,buffers[src]);
  gl.bindBuffer(gl.COPY_WRITE_BUFFER,history[index]);
  gl.copyBufferSubData(gl.COPY_READ_BUFFER,gl.COPY_WRITE_BUFFER,0,0,P.count*24);
  gl.bindBuffer(gl.COPY_READ_BUFFER,null);gl.bindBuffer(gl.COPY_WRITE_BUFFER,null);
 }
 function initHistory(){
  if(!history.length){for(let i=0;i<7;i++){const b=gl.createBuffer();history.push(b);gl.bindBuffer(gl.COPY_WRITE_BUFFER,b);gl.bufferData(gl.COPY_WRITE_BUFFER,maxParticles*24,gl.DYNAMIC_COPY);}gl.bindBuffer(gl.COPY_WRITE_BUFFER,null);}
  historyHead=0;for(let i=0;i<7;i++)copyHistory(i);historyTime=t;historyPeriod=P.trailDuration/6;historyReady=true;
 }
 function configureTrailVAO(mode=trailVaos){
  gl.bindVertexArray(mode[src]);
  for(let i=0;i<7;i++){gl.bindBuffer(gl.ARRAY_BUFFER,history[(historyHead-i+7)%7]);gl.enableVertexAttribArray(3+i);gl.vertexAttribPointer(3+i,3,gl.FLOAT,false,24,0);gl.vertexAttribDivisor(3+i,1);}
  gl.bindBuffer(gl.ARRAY_BUFFER,null);
 }
 function simulate(dt,reset,count){
  gl.useProgram(sim);gl.uniform1f(su.uTime,t);gl.uniform1f(su.uDelta,dt);gl.uniform1f(su.uTurb,P.turbulence);gl.uniform1f(su.uFreq,P.frequency);gl.uniform1f(su.uAttract,P.attraction);gl.uniform1f(su.uSwirl,P.swirl);gl.uniform1f(su.uGravity,P.gravity);gl.uniform1f(su.uDamp,P.damping);gl.uniform1i(su.uShape,P.shape);gl.uniform1i(su.uSphereSurface,P.sphereSurface);gl.uniform1f(su.uCubeRoundness,P.squareRoundness);gl.uniform1i(su.uReset,reset?1:0);gl.uniform3fv(su.uCursor,cursor.position);gl.uniform1f(su.uCursorRadius,cursor.radius);gl.uniform1f(su.uCursorForce,reset?0:cursor.force);
  gl.bindVertexArray(vaos[src]);gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,feedback);gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffers[1-src]);gl.enable(gl.RASTERIZER_DISCARD);gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,count);gl.endTransformFeedback();gl.disable(gl.RASTERIZER_DISCARD);gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null);gl.bindVertexArray(null);src=1-src;
 }
 function render(now){
  if(document.getElementById('biom')){
   document.addEventListener('particles-resume',()=>requestAnimationFrame(render),{once:true});
   return;
  }
  let dt=Math.min(.035,Math.max(.001,(now-last)/1000));last=now;
  const dpr=Math.min(devicePixelRatio||1,1.8),w=Math.floor(innerWidth*dpr),h=Math.floor(innerHeight*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}
  if(resetRequested||lastCount!==P.count){simulate(0,true,P.count);lastCount=P.count;resetRequested=false;historyReady=false}
  if(P.geometry===2){
   if(!historyReady)initHistory();
   else if(!pause&&t-historyTime>=historyPeriod){historyHead=(historyHead+1)%7;copyHistory(historyHead);historyTime=t;historyPeriod=P.trailDuration/6;}
  }else historyReady=false;
  const collapsed=true,mobile=innerWidth<=700;
  const offsetX=collapsed||mobile?0:-Math.min(.38,320/innerWidth);const offsetY=!collapsed&&mobile?.28:0;
  const fit=mobile?Math.min(1,innerWidth/innerHeight*1.35):Math.min(1,(innerWidth-(collapsed?0:300))/innerHeight*.95);

  if(!pause&&P.auto)yaw+=dt*.10*P.speed;
  updateCursor(dt,w/h,fit,offsetX,offsetY);
  if(!pause){t+=dt*P.speed;simulate(dt*P.speed,false,P.count);}

  const trailPhase=Math.min(1,Math.max(0,(t-historyTime)/historyPeriod));
  const depthMap=P.palette===1;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if(depthMap)gl.clearColor(0,0,0,1);else gl.clearColor(.024,.028,.042,1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  if(depthMap){gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);}
  else{gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}
  const u=P.geometry===2?tu:P.geometry===1?fu:du;
  gl.useProgram(P.geometry===2?trail:P.geometry===1?fiber:draw);
  gl.uniform1i(u.uDepthMap,depthMap?1:0);gl.uniform3fv(u.uDepthNear,rgb(P.depthNear));gl.uniform3fv(u.uDepthFar,rgb(P.depthFar));
  gl.uniform1f(u.uDepthSpan,P.shape===3?P.sphereRadius:P.shape===4?P.squareSize*.5*(Math.sqrt(3)*(1-P.squareRoundness)+P.squareRoundness):3.5);
  gl.uniform1f(u.uYaw,yaw);gl.uniform1f(u.uPitch,pitch);gl.uniform1f(u.uAspect,w/h);gl.uniform1f(u.uZoom,zoom*fit);gl.uniform1f(u.uSize,P.size);gl.uniform1f(u.uSphereScale,shapeScale());gl.uniform1f(u.uDpr,dpr);gl.uniform1f(u.uOffsetX,offsetX);gl.uniform1f(u.uOffsetY,offsetY);gl.uniform1f(u.uTime,t);gl.uniform1f(u.uOpacity,P.opacity);
  const speedColor=P.palette===0&&P.prismMode===1;
  gl.uniform1i(u.uPrismMode,speedColor?1:0);
  gl.uniform1f(u.uColorSpeed,P.speed*shapeScale()/Math.max(.1,P.speedWarm));
  (speedColor?speedPalette:palettes[P.palette].colors).forEach((c,i)=>gl.uniform3fv(u['uC'+i],rgb(c)));
  if(P.geometry===2){
   gl.uniform1f(u.uHeight,h);gl.uniform1f(u.uTrailPhase,trailPhase);gl.uniform1i(u.uShape,P.shape);gl.uniform1i(u.uSphereSurface,P.sphereSurface);gl.uniform1f(u.uCubeRoundness,P.squareRoundness);configureTrailVAO();
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,trailSections*2,P.count);
  }
  else if(P.geometry===1){gl.uniform1i(u.uShape,P.shape);gl.uniform1f(u.uCubeRoundness,P.squareRoundness);gl.uniform1f(u.uFiberLength,P.fiberLength);gl.uniform1f(u.uHeight,h);gl.bindVertexArray(fiberVaos[src]);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,P.count);}
  else{gl.bindVertexArray(vaos[src]);gl.drawArrays(gl.POINTS,0,P.count);}
  gl.bindVertexArray(null);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);
  requestAnimationFrame(render);
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail('Контекст GPU потерян. Перезагрузите страницу.')});
 requestAnimationFrame(render);
}
try{start()}catch(e){console.error(e);fail(e.message)}
const clockOptions=$('#clock-options');
for(const choice of clockOptions.querySelectorAll('button')){
 choice.onclick=()=>{
  const biom=$('#biom');
  if(choice.dataset.clock==='biom'&&!biom){
   const view=document.createElement('iframe');
   view.id='biom';
   view.title='Часы Биом';
   view.src='./biom.html';
   document.body.append(view);
   cursor.inside=false;
  }else if(choice.dataset.clock==='particles'&&biom){
   biom.remove();
   document.dispatchEvent(new Event('particles-resume'));
  }
  for(const option of clockOptions.querySelectorAll('button'))option.setAttribute('aria-pressed',String(choice===option));
  clockOptions.hidePopover();
  $('#switch-clock').focus({preventScroll:true});
 };
}
