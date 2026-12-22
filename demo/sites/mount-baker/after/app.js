(() => {
'use strict';
const $ = id => document.getElementById(id);
const canvas = $('terrain'), stage = $('stage'), chart = $('chart');
const n = TERRAIN.size, k = n - 1, exaggeration = 1.15;
const raw = atob(TERRAIN.heights), elev = new Uint16Array(n*n);
let lo = Infinity, hi = -Infinity, summit = 0;
for (let i=0;i<elev.length;i++) { const h=elev[i]=raw.charCodeAt(i*2)+256*raw.charCodeAt(i*2+1); if(h<lo) lo=h; if(h>hi){hi=h;summit=i;} }
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), mix=(a,b,t)=>a+(b-a)*t;
const fmt = x => Math.round(x).toLocaleString('en-US');
const meters = x => `${fmt(x)} m`;
const widthM=TERRAIN.metersPerCell*k, depthM=widthM;
const unit=2/widthM, dz=depthM*unit, base=lo-255, heightScale=unit*exaggeration;
const world=(x,z,h)=>[(x-.5)*2,(h-base)*heightScale,(z-.5)*dz];
const sample=(x,z)=>{const gx=clamp(x,0,1)*k,gz=clamp(z,0,1)*k,a=Math.min(k-1,Math.floor(gx)),b=Math.min(k-1,Math.floor(gz)),i=b*n+a,u=gx-a,v=gz-b;return u+v<=1?elev[i]*(1-u-v)+elev[i+1]*u+elev[i+n]*v:elev[i+n+1]*(u+v-1)+elev[i+n]*(1-u)+elev[i+1]*(1-v);};
const peak={x:(summit%n)/k,z:Math.floor(summit/n)/k,h:hi};
const point=(x,z)=>({x,z,h:sample(x,z)});
$('summit-value').textContent=meters(hi); $('lowest').textContent=fmt(lo); $('middle').textContent=fmt(Math.round((lo+hi)/200)*100); $('highest').textContent=fmt(hi);
$('grid-info').textContent=`${n} × ${n} samples · ${TERRAIN.metersPerCell} m spacing`;
const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false});
if(!gl){$('hover-height').textContent='WebGL 2 is unavailable';return;}
function program(v,f){ const p=gl.createProgram(); for(const [type,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(p,s);gl.deleteShader(s);}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p; }
const transform=`uniform vec3 rightV,upV,eyeV,target;uniform vec2 fit;
vec4 project(vec3 p){p-=target;return vec4(dot(p,rightV)*fit.x,dot(p,upV)*fit.y,-dot(p,eyeV)*.16,1.);}`;
const meshProg=program(`#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 normal;layout(location=2) in float kind;
${transform}
out vec3 pos,norm;flat out float surface;
void main(){pos=p;norm=normal;surface=kind;gl_Position=project(p);}`,
`#version 300 es
precision highp float;precision highp usampler2D;
in vec3 pos,norm;flat in float surface;out vec4 color;
uniform vec3 sun,sunTint;uniform vec2 extents, heightInfo;uniform usampler2D dem;uniform bool contours;
float terrain(vec2 uv){vec2 g=uv*float(textureSize(dem,0).x-1);ivec2 i=ivec2(floor(g));ivec2 j=min(i+1,textureSize(dem,0)-1);vec2 f=fract(g);return mix(mix(float(texelFetch(dem,i,0).r),float(texelFetch(dem,ivec2(j.x,i.y),0).r),f.x),mix(float(texelFetch(dem,ivec2(i.x,j.y),0).r),float(texelFetch(dem,j,0).r),f.x),f.y);}
float shade(){
vec2 uv=pos.xz/extents+.5;vec2 walk=normalize(sun.xz);float slope=sun.y/length(sun.xz);float horizon=-1.;
for(int i=0;i<27;i++){float t=float(i);float d=.0105+.008*t+.00068*t*t;vec2 at=uv+walk*d/extents;if(any(lessThan(at,vec2(0)))||any(greaterThan(at,vec2(1))))break;float other=(terrain(at)-heightInfo.x)*heightInfo.y;horizon=max(horizon,(other-pos.y-.0019)/d);}
return smoothstep(horizon-.035,horizon+.038,slope);}
void main(){
vec3 N=normalize(norm);float h=pos.y/heightInfo.y+heightInfo.x;
if(surface>1.5){float gridShadow=1.-smoothstep(0.,.16,length(max(abs(pos.xz-vec2(.036,.040))-extents*.5,0.)));color=vec4(.16,.22,.16,gridShadow*.24);return;}
float light=max(dot(N,sun),0.);float grain=sin(pos.x*499.+sin(pos.z*327.)*2.)*sin(pos.z*478.+sin(pos.y*261.)*2.);
if(surface>.5){float line=sin(h*.032+sin(pos.x*18.+pos.z*24.)*.65)*.029+sin(h*.116+pos.x*13.)*.014;vec3 strata=mix(vec3(.235,.275,.208),vec3(.429,.410,.319),smoothstep(heightInfo.x+100.,heightInfo.x+1350.,h))+line+grain*.012;strata*=.78+.30*light;vec3 foot=vec3(.714,.665,.532)*(.72+.23*light);float band=smoothstep(heightInfo.x+60.,heightInfo.x+70.,h);color=vec4(mix(foot,strata,band),1);return;}
float broken=sin(pos.x*45.+pos.z*54.)*47.+sin(pos.x*90.-pos.z*65.)*29.;
float steep=1.-N.y;
vec3 forest=mix(vec3(.205,.351,.261),vec3(.421,.485,.312),smoothstep(460.,1750.,h+broken));
vec3 rock=mix(vec3(.385,.405,.340),vec3(.570,.540,.464),smoothstep(1050.,2900.,h));
float rocky=max(smoothstep(.115,.39,steep)*smoothstep(420.,1690.,h+broken),smoothstep(1410.,2210.,h+broken)*.91);
vec3 ground=mix(forest,rock,rocky);float snow=smoothstep(1900.+steep*1000.,2390.+steep*1200.,h+broken);
float vis=shade(); float lit=light*vis;
vec3 earth=ground*(.65+.48*lit)*mix(vec3(.83,.94,1.05),sunTint,lit);
vec3 ice=mix(vec3(.435,.594,.674),vec3(.963,.955,.896)*sunTint,smoothstep(.04,.91,lit));
vec3 mat=mix(earth,ice,snow)+grain*.022;
float contour=h/100.;float dh=fwidth(contour);float dist=abs(fract(contour+.5)-.5);float major=1.-step(.1,abs(mod(floor(contour+.5),5.)));
float ink=(1.-smoothstep(dh*.23,dh*.89+.013,dist))*(1.-smoothstep(.36,.95,dh));
if(contours)mat=mix(mat,mat*.68+vec3(.063,.049,.035),ink*(.28+.26*major));
color=vec4(mat,1.);
}`);
const lineProg=program(`#version 300 es
layout(location=0) in vec3 p;${transform}
void main(){gl_Position=project(p);gl_Position.z-=.00105;}`,`#version 300 es
precision mediump float;out vec4 color;uniform vec4 ink;void main(){color=ink;}`);
const meshUniforms={}, lineUniforms={};
for(const name of ['rightV','upV','eyeV','target','fit','sun','sunTint','extents','heightInfo','dem','contours'])meshUniforms[name]=gl.getUniformLocation(meshProg,name);
for(const name of ['rightV','upV','eyeV','target','fit','ink'])lineUniforms[name]=gl.getUniformLocation(lineProg,name);
const v=[],indices=[];
function vertex(p,norm,kind){v.push(...p,...norm,kind);return v.length/7-1;}
for(let z=0;z<n;z++)for(let x=0;x<n;x++){
 const i=z*n+x,h=elev[i], dx=(elev[z*n+Math.min(k,x+1)]-elev[z*n+Math.max(0,x-1)])*exaggeration/(widthM/k*(x===0||x===k?1:2)),dy=(elev[Math.min(k,z+1)*n+x]-elev[Math.max(0,z-1)*n+x])*exaggeration/(depthM/k*(z===0||z===k?1:2));
 vertex(world(x/k,z/k,h),[-dx,1,-dy],0);
 if(x<k&&z<k)indices.push(i,i+n,i+1,i+1,i+n,i+n+1);
}
for(const [xy,no] of [[i=>[i,0],[0,0,-1]],[i=>[i,k],[0,0,1]],[i=>[0,i],[-1,0,0]],[i=>[k,i],[1,0,0]]]){
 const s=v.length/7;
 for(let j=0;j<n;j++){const [x,z]=xy(j);vertex(world(x/k,z/k,elev[z*n+x]),no,1);vertex(world(x/k,z/k,base),no,1);if(j<k){const a=s+j*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
}
// A closed underside and a translucent contact shadow on the map sheet.
for(const [type,inset,y] of [[1,0,0],[2,.26,-.008]]){
 const s=v.length/7;
 for(const [x,z] of [[-1,-1],[1,-1],[-1,1],[1,1]])vertex([x*(1+inset),y,z*(dz/2+inset)],[0,-1,0],type);
 indices.push(s,s+1,s+2,s+1,s+3,s+2);
}
const vao=gl.createVertexArray();gl.bindVertexArray(vao);
const mesh=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,mesh);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);
for(const [idx,num,offset] of [[0,3,0],[1,3,12],[2,1,24]]){gl.enableVertexAttribArray(idx);gl.vertexAttribPointer(idx,num,gl.FLOAT,false,28,offset);}
const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(indices),gl.STATIC_DRAW);
const lineVao=gl.createVertexArray();gl.bindVertexArray(lineVao);const lineBuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,lineBuf);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R16UI,n,n,0,gl.RED_INTEGER,gl.UNSIGNED_SHORT,elev);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const basis=(a,b)=>({right:[Math.cos(a),0,-Math.sin(a)],up:[-Math.sin(a)*Math.sin(b),Math.cos(b),-Math.cos(a)*Math.sin(b)],eye:[Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)]});
const home={az:.35,el:.61,zoom:1};const current={...home}, goal={...home};
const initial=basis(home.az,home.el);
let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
for(let j=0;j<v.length;j+=7){if(v[j+6]>1.5)continue;const p=[v[j],v[j+1],v[j+2]],x=dot(p,initial.right),y=dot(p,initial.up);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
const cx=(x0+x1)/2,cy=(y0+y1)/2;
const target=initial.right.map((r,i)=>r*cx+initial.up[i]*cy+(i===1?.17:0)*initial.eye[i]);
let W=0,H=0,scale=1,cam=initial, queued=0,last=0, pendingPick=null,cursorPoint=null;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const pixelRatio=()=>window.devicePixelRatio||1;
function resize(){const rect=canvas.getBoundingClientRect(),d=pixelRatio();W=rect.width;H=rect.height;canvas.width=Math.round(W*d);canvas.height=Math.round(H*d);gl.viewport(0,0,canvas.width,canvas.height);drawChart();request();}
function screen(p){const rel=p.map((x,i)=>x-target[i]);return [W*.5+dot(rel,cam.right)*scale,H*.5-dot(rel,cam.up)*scale];}
function locate(el,p,margin=0){if(!p){el.hidden=true;return;}const [x,y]=screen(world(p.x,p.z,p.h));el.hidden=x<margin||x>W-margin||y<margin||y>H-margin;el.style.left=x+'px';el.style.top=y+'px';if(el.id==='summit')el.classList.toggle('flip',x>W-124);}
function pick(x,y){
 if(!W||!H)return null;
 const origin=target.map((t,i)=>t+(x-W/2)/scale*cam.right[i]+(H/2-y)/scale*cam.up[i]+4*cam.eye[i]);
 let enter=0,exit=8;
 for(const [i,a,b] of [[0,-1,1],[1,0,(hi-base)*heightScale],[2,-dz/2,dz/2]]){const d=cam.eye[i];if(Math.abs(d)<1e-9){if(origin[i]<a||origin[i]>b)return null;continue;}const t1=(origin[i]-a)/d,t2=(origin[i]-b)/d;enter=Math.max(enter,Math.min(t1,t2));exit=Math.min(exit,Math.max(t1,t2));}
 if(exit<enter)return null;
 function test(t){const [wx,wy,wz]=origin.map((a,i)=>a-t*cam.eye[i]);const p=point(wx/2+.5,wz/dz+.5);return [wy-(p.h-base)*heightScale,p];}
 const stride=Math.min(2,dz)/k*.52;let prev=enter;
 for(let t=enter;;t=Math.min(t+stride,exit)){const [dy,p]=test(t);if(dy<=0){if(t===enter&&dy<-.003)return null;let a=prev,b=t;for(let j=0;j<10;j++){const mid=(a+b)*.5;if(test(mid)[0]>0)a=mid;else b=mid;}return t===prev?p:test((a+b)*.5)[1];}if(t===exit)break;prev=t;}
 return null;
}
const sunInput=$('sun');let sunlight=[0,1,0],tint=[1,1,1];
function sunUpdate(){const t=Number(sunInput.value)/100, alt=.12+.60*Math.sin(Math.PI*t),az=(.5-t)*Math.PI;
 sunlight=[Math.sin(az)*Math.cos(alt),Math.sin(alt),Math.cos(az)*Math.cos(alt)];
 const warm=Math.pow(Math.abs(t-.5)*2,1.7);tint=[1.055+warm*.11,1.01-warm*.105,.955-warm*.31];
 const phases=t<.5?[[236,212,179],[207,192,175]]:[[235,199,176],[188,179,182]];
 for(const [i,name] of ['--stage-light','--stage-dark'].entries()){const noon=i===0?[234,234,213]:[203,218,206];stage.style.setProperty(name,`rgb(${noon.map((c,j)=>Math.round(mix(c,phases[i][j],warm))).join(' ')})`);}
 sunInput.setAttribute('aria-valuetext',t===0?'Dawn':t===1?'Dusk':t===.5?'Midday':t<.5?'Morning sun':'Afternoon sun');request();
}
function uniforms(u){gl.uniform3fv(u.rightV,cam.right);gl.uniform3fv(u.upV,cam.up);gl.uniform3fv(u.eyeV,cam.eye);gl.uniform3fv(u.target,target);gl.uniform2f(u.fit,2*scale/W,2*scale/H);}
function request(){if(!queued)queued=requestAnimationFrame(render);}
function render(time){queued=0;if(!W||!H)return;const dt=last?Math.min(45,time-last):16;last=time;let moving=false;
 for(const key of Object.keys(goal)){const diff=goal[key]-current[key];if(reduce.matches||Math.abs(diff)<1e-4)current[key]=goal[key];else{current[key]+=diff*(1-Math.exp(-dt/54));moving=true;}}
 cam=basis(current.az,current.el);scale=Math.min(W*(W<530?.955:.91)/(x1-x0),H*(W<530?.84:.87)/(y1-y0))*current.zoom;
 if(pendingPick){cursorPoint=pick(...pendingPick);pendingPick=null;}
 if(moving&&pointerPosition&&!pointers.size)cursorPoint=pick(...pointerPosition);
 $('hover-height').textContent=cursorPoint?meters(cursorPoint.h):'Elevation probe';
 $('needle').setAttribute('transform',`rotate(${Math.atan2(-cam.right[2],-cam.up[2])*180/Math.PI} 22 22)`);
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.useProgram(meshProg);uniforms(meshUniforms);gl.uniform3fv(meshUniforms.sun,sunlight);gl.uniform3fv(meshUniforms.sunTint,tint);gl.uniform2f(meshUniforms.extents,2,dz);gl.uniform2f(meshUniforms.heightInfo,base,heightScale);gl.uniform1i(meshUniforms.contours,$('contours').checked?1:0);gl.bindVertexArray(vao);
 gl.depthMask(false);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_INT,(indices.length-6)*4);gl.depthMask(true);gl.drawElements(gl.TRIANGLES,indices.length-6,gl.UNSIGNED_INT,0);
 if(profile.length===2){gl.useProgram(lineProg);uniforms(lineUniforms);gl.bindVertexArray(lineVao);gl.uniform4f(lineUniforms.ink,.995,.908,.754,.95);gl.drawArrays(gl.TRIANGLES,0,lineCount);gl.uniform4f(lineUniforms.ink,.64,.19,.095,1);gl.drawArrays(gl.LINE_STRIP,lineCount,lineSamples);}
 locate($('summit'),peak,8);locate($('point-a'),profile[0],10);locate($('point-b'),profile[1],10);
 if(moving)request();else last=0;
}
const spanX=.61,spanZ=.22;
const startT=Math.min(1,(peak.x-.07)/spanX,(peak.z-.07)/spanZ),endT=Math.min(1,(.93-peak.x)/spanX,(.93-peak.z)/spanZ);
let profile=[point(peak.x-spanX*startT,peak.z-spanZ*startT),point(peak.x+spanX*endT,peak.z+spanZ*endT)];
let samples=[],distance=0,climb=0,lineCount=0,lineSamples=0;
function refreshProfile(message){
 const [a,b]=profile;samples=[];distance=0;climb=0;
 $('start-value').textContent=a?meters(a.h):'—';$('end-value').textContent=b?meters(b.h):'—';
 if(a&&b){const de=b.x-a.x,dn=b.z-a.z;distance=Math.hypot(de*widthM,dn*depthM);const steps=Math.max(2,Math.ceil(Math.hypot(de,dn)*k*2));
 const ribbon=[],wire=[];const len=Math.hypot(de,dn)||1,rx=-dn/len*.0021,rz=de/len*.0021;
 for(let i=0;i<=steps;i++){const t=i/steps,x=mix(a.x,b.x,t),z=mix(a.z,b.z,t),h=sample(x,z);if(i)climb+=Math.max(0,h-samples[i-1]);samples.push(h);wire.push(...world(x,z,h+6));
 const t0=Math.max(0,(i-1)/steps),px=mix(a.x,b.x,t0),pz=mix(a.z,b.z,t0);
 if(i){const g=(x,z,f)=>world(x+rx*f,z+rz*f,sample(x+rx*f,z+rz*f)+4);const p=g(px,pz,-1),q=g(px,pz,1),r=g(x,z,-1),s=g(x,z,1);ribbon.push(...p,...q,...r,...r,...q,...s);}}
 lineCount=ribbon.length/3;lineSamples=wire.length/3;gl.bindBuffer(gl.ARRAY_BUFFER,lineBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(ribbon.concat(wire)),gl.DYNAMIC_DRAW);
 }
 $('distance').textContent=b?`${(distance/1000).toFixed(2)} km`:'—';$('climb').textContent=b?`+${meters(climb)}`:'—';
 if(message)$('profile-help').textContent=message;
 chart.setAttribute('aria-label',b?`Elevation profile from ${meters(a.h)} to ${meters(b.h)}, ${(distance/1000).toFixed(2)} kilometers, ${meters(climb)} climbed.`:'Elevation profile, waiting for two points.');
 drawChart();request();
}
function drawChart(){
 const r=chart.getBoundingClientRect(),w=r.width,h=r.height,d=pixelRatio();if(!w||!h)return;
 chart.width=Math.round(w*d);chart.height=Math.round(h*d);const ctx=chart.getContext('2d');ctx.scale(d,d);
 const x=45,y=12,tw=w-x-9,th=h-36,by=y+th;
 const high=samples.length?Math.max(...samples):hi,low=samples.length?Math.min(...samples):lo;
 const gap=Math.max(100,Math.ceil((high-low)/400)*100),floor=Math.floor((low-gap*.13)/gap)*gap,ceil=Math.max(floor+gap*2,Math.ceil((high+gap*.12)/gap)*gap);
 const gy=e=>by-(e-floor)/(ceil-floor)*th;
 ctx.font='13px system-ui';ctx.textAlign='right';ctx.textBaseline='middle';
 for(let e=floor;e<=ceil;e+=gap){const py=gy(e);ctx.strokeStyle=e===floor?'#969482':'#d1c9b6';ctx.beginPath();ctx.moveTo(x,py+.5);ctx.lineTo(w-9,py+.5);ctx.stroke();ctx.fillStyle='#52594d';ctx.fillText(fmt(e),x-6,py);}
 ctx.strokeStyle='#d1c9b6';ctx.beginPath();for(let i=0;i<=4;i++){const xx=x+tw*i/4;ctx.moveTo(xx+.5,y);ctx.lineTo(xx+.5,by);}ctx.stroke();
 ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.fillStyle='#52594d';ctx.fillText('0',x, h-4);ctx.textAlign='right';if(samples.length)ctx.fillText(`${(distance/1000).toFixed(2)} km`,w-9,h-4);
 if(!samples.length)return;
 const coords=samples.map((e,i)=>[x+tw*i/(samples.length-1),gy(e)]);
 const draw=()=>{ctx.beginPath();for(const [i,[xx,yy]] of coords.entries())i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);};
 draw();ctx.lineTo(x+tw,by);ctx.lineTo(x,by);ctx.closePath();const fade=ctx.createLinearGradient(0,y,0,by);fade.addColorStop(0,'#ae52376e');fade.addColorStop(1,'#ae523714');ctx.fillStyle=fade;ctx.fill();
 draw();ctx.strokeStyle='#a13c26';ctx.lineWidth=2;ctx.lineJoin='round';ctx.stroke();
 for(const [xx,yy] of [coords[0],coords.at(-1)]){ctx.beginPath();ctx.arc(xx,yy,3.3,0,Math.PI*2);ctx.fillStyle='#a13c26';ctx.fill();}
 if(high>hi-35){const [xx,yy]=coords[samples.indexOf(high)];ctx.beginPath();ctx.arc(xx,yy,3.5,0,Math.PI*2);ctx.fillStyle='#a13c26';ctx.fill();ctx.strokeStyle='#f6f0e3';ctx.lineWidth=1.2;ctx.stroke();}
}
function select(p){if(!p)return;if(profile.length===2)profile=[];if(profile.length===1&&Math.hypot(p.x-profile[0].x,p.z-profile[0].z)<.002)return;profile.push(p);refreshProfile(profile.length===1?'Select point B on the terrain.':'Select two points to draw a new profile.');}
const pointers=new Map();let drag=false,multi=false,pointerPosition=null;
function pos(e){const b=canvas.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top];}
function zoom(f){goal.zoom=clamp(goal.zoom*f,.70,2.65);request();}
function orbit(x,y){goal.az-=x*.008;goal.el=clamp(goal.el+y*.007,.26,1.35);request();}
function reset(){Object.assign(goal,home);request();}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;const [x,y]=pos(e);if(!pointers.size){drag=false;multi=false;}else multi=true;pointers.set(e.pointerId,{x,y,sx:x,sy:y});canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{const [x,y]=pos(e);const p=pointers.get(e.pointerId);pointerPosition=[x,y];if(!p){pendingPick=pointerPosition;request();return;}
 const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
 if(other){const before=Math.hypot(p.x-other.x,p.y-other.y),after=Math.hypot(x-other.x,y-other.y);if(before>12&&after>12)zoom(after/before);drag=true;}
 else if(drag||Math.hypot(x-p.sx,y-p.sy)>4){drag=true;orbit(x-p.x,y-p.y);}
 if(drag){cursorPoint=null;canvas.classList.add('dragging');}p.x=x;p.y=y;});
function release(e,selectPoint){const p=pointers.get(e.pointerId);if(!p)return;pointers.delete(e.pointerId);if(!pointers.size){canvas.classList.remove('dragging');if(selectPoint&&!drag&&!multi){pointerPosition=pos(e);cursorPoint=pick(...pointerPosition);select(cursorPoint);}request();}}
canvas.addEventListener('pointerup',e=>release(e,true));canvas.addEventListener('pointercancel',e=>release(e,false));canvas.addEventListener('lostpointercapture',e=>release(e,false));
canvas.addEventListener('pointerleave',()=>{pointerPosition=null;pendingPick=null;cursorPoint=null;request();});
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*(e.deltaMode===1?.024:e.deltaMode===2?.28:.00135)));},{passive:false});
canvas.addEventListener('keydown',e=>{const actions={ArrowLeft:()=>orbit(-17,0),ArrowRight:()=>orbit(17,0),ArrowUp:()=>orbit(0,13),ArrowDown:()=>orbit(0,-13),'+':()=>zoom(1.17),'=':()=>zoom(1.17),'-':()=>zoom(1/1.17),Home:reset,Enter:()=>select(pick(W/2,H/2)),' ':()=>select(pick(W/2,H/2))};if(actions[e.key]){e.preventDefault();actions[e.key]();}});
$('zoom-in').onclick=()=>zoom(1.18);$('zoom-out').onclick=()=>zoom(1/1.18);$('reset').onclick=reset;
$('contours').onchange=request;sunInput.oninput=sunUpdate;
$('new-profile').onclick=()=>{profile=[];refreshProfile('Select point A on the terrain.');canvas.focus({preventScroll:true});};
new ResizeObserver(resize).observe(stage);new ResizeObserver(drawChart).observe(chart);
window.addEventListener('resize',resize);sunUpdate();refreshProfile();resize();
})();
