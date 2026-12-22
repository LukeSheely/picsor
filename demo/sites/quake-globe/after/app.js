'use strict';
const $ = id => document.getElementById(id);
const DAY = 86400000, D = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = v => ((v + 180) % 360 + 360) % 360 - 180;
const date = new Intl.DateTimeFormat('en-GB', {timeZone:'UTC', month:'short', day:'numeric'});
const fullDate = new Intl.DateTimeFormat('en-GB', {timeZone:'UTC', month:'short', day:'numeric', year:'numeric'});
const hm = t => new Date(t).toISOString().slice(11,16);
const position = (lon, lat) => {
  const l = lon * D, p = lat * D, c = Math.cos(p);
  return [c * Math.sin(l), Math.sin(p), c * Math.cos(l)];
};
const stops = [[0,255,142,110],[.21,248,190,124],[.43,185,203,160],[.65,125,191,196],[1,121,168,241]];
function depthColor(depth) {
  const t = clamp(depth / 700, 0, 1);
  let i = 1; while(t > stops[i][0]) i++;
  const a = stops[i-1], b = stops[i], f = (t-a[0])/(b[0]-a[0]);
  return a.slice(1).map((n,j) => Math.round(n+(b[j+1]-n)*f)).join(',');
}
const events = QUAKES.map(([lon,lat,depth,mag,time,place]) => ({lon,lat,depth,mag,time,place:place || `${Math.abs(lat).toFixed(2)}°${lat<0?'S':'N'}, ${Math.abs(lon).toFixed(2)}°${lon<0?'W':'E'}`,xyz:position(lon,lat),color:depthColor(depth)})).sort((a,b)=>a.time-b.time);
const ranked = [...events].sort((a,b)=>b.mag-a.mag).slice(0,5);
const start = events[0].time, end = start + 30*DAY;
$('dates').textContent = `${date.format(start)} – ${fullDate.format(events.at(-1).time)}`;
$('total').textContent = events.length.toLocaleString('en-US');
$('peak').textContent = ranked[0].mag.toFixed(1);
let selected = ranked[0], flight = null, hover = null, dirty = true;
const rowButtons = ranked.map((q,i)=>{
  const li = document.createElement('li'), button = document.createElement('button');
  button.type='button';
  for(const [className,text] of [['rank-index',String(i+1).padStart(2,'0')],['rank-mag',q.mag.toFixed(1)],['rank-place',q.place],['rank-arrow','↗']]) {
    const span=document.createElement('span'); span.className=className; span.textContent=text;
    if(className==='rank-mag') span.style.color=`rgb(${q.color})`;
    if(className==='rank-arrow'||className==='rank-index') span.setAttribute('aria-hidden','true');
    button.append(span);
  }
  button.addEventListener('click',e=>{
    if(q.time>current){pause();setTime(q.time);}
    showEvent(q,true);
    if(e.detail>0 && matchMedia('(max-width: 650px)').matches && window.scrollY>65){
      window.scrollTo({top:0,behavior:reduce.matches?'instant':'smooth'});
    }
  });
  li.append(button); $('ranks').append(li); return button;
});
function showEvent(q, fly) {
  selected=q; dirty=true;
  $('detail').style.setProperty('--selected',`rgb(${q.color})`);
  $('selectedMag').textContent=`M ${q.mag.toFixed(1)}`;
  $('place').textContent=q.place;
  $('depth').textContent=`${q.depth} km deep`;
  $('origin').dateTime=new Date(q.time).toISOString();
  $('origin').textContent=`${date.format(q.time)} · ${new Date(q.time).toISOString().slice(11,19)} UTC`;
  rowButtons.forEach((b,i)=>b.setAttribute('aria-current',String(ranked[i]===q)));
  if(fly) aim(q.lon,q.lat,Math.max(1,zoom));
}
const canvas=$('globe'), ctx=canvas.getContext('2d');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let width=1,height=1,dpr=1,cx=0,cy=0,r0=1,r=1;
let lon=151,lat=13,zoom=1,targetZoom=1,vx=0,vy=0,idle=0;
let visible=[], basis=[];
const pointers=new Map(); let grab=null,pinch=null,multi=false;
const grid=[];
for(let p=-75;p<=75;p+=15){const line=[];for(let l=-180;l<=180;l+=3)line.push(position(l,p));grid.push({line,major:p===0});}
for(let l=-180;l<180;l+=15){const line=[];for(let p=-90;p<=90;p+=3)line.push(position(l,p));grid.push({line,major:l===0||l===180||l===-180});}
// Rasterize the supplied rings once, then sample the resulting land mask on the sphere.
const atlas=document.createElement('canvas'); atlas.width=1440; atlas.height=720;
const mask=atlas.getContext('2d',{willReadFrequently:true});
function traceRings(data){
  if(!Array.isArray(data)||!data.length)return;
  if(Array.isArray(data[0])&&typeof data[0][0]==='number'){
    data.forEach(([x,y],i)=>mask[i?'lineTo':'moveTo']((x+180)*4,(90-y)*4));mask.closePath();
  }else data.forEach(traceRings);
}
mask.fillStyle='white'; mask.beginPath(); traceRings(LAND); mask.fill('evenodd');
const pixels=mask.getImageData(0,0,1440,720).data;
const land=[];
const samples=47000, golden=(Math.sqrt(5)-1)/2;
for(let i=0;i<samples;i++){
  const p=Math.asin(1-2*(i+.5)/samples)/D, l=360*((i*golden)%1)-180;
  if(pixels[(Math.floor((90-p)*4)*1440+Math.floor((l+180)*4))*4+3]>127)land.push(position(l,p));
}
const dotColors=['#2a4b57','#365d6c','#43717e','#528393','#6495a3','#78a7b4','#8db9c3'];
function measure(){
  const box=canvas.getBoundingClientRect(); width=box.width; height=box.height; dpr=window.devicePixelRatio||1;
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const narrow=width<500;
  cx=width/2;cy=narrow?height*.450:height*.50;
  r0=Math.min(narrow?width*.440:width*.405,narrow?height*.382:height*.460);
  dirty=true;
}
new ResizeObserver(measure).observe(canvas);measure();
function project(v){
  const [si,co,sp,cp]=basis;
  const d=v[0]*si+v[2]*co;
  return [v[0]*co-v[2]*si,v[1]*cp-d*sp,v[1]*sp+d*cp];
}
function circle(x,y,s){ctx.beginPath();ctx.arc(x,y,s,0,TAU);}
function draw(now){
  dirty=false;
  r=r0*zoom;
  const l=lon*D,p=lat*D;basis=[Math.sin(l),Math.cos(l),Math.sin(p),Math.cos(p)];
  ctx.clearRect(0,0,width,height);
  const halo=ctx.createRadialGradient(cx,cy,r-1,cx,cy,r+24);
  halo.addColorStop(0,'#73c6e064');halo.addColorStop(.18,'#4a92ad26');halo.addColorStop(1,'#3383a000');
  circle(cx,cy,r+24);ctx.fillStyle=halo;ctx.fill();
  // Reference ring and angular graduations are fixed to the viewport, not the Earth.
  ctx.strokeStyle='#55798e48';ctx.lineWidth=1;circle(cx,cy,r+13);ctx.stroke();ctx.beginPath();
  for(let i=0;i<72;i++){
    const a=i*TAU/72,c=Math.cos(a),s=Math.sin(a), inner=r+(i%6===0?8:11);
    ctx.moveTo(cx+c*inner,cy+s*inner);ctx.lineTo(cx+c*(r+14),cy+s*(r+14));
  }
  ctx.stroke();
  ctx.beginPath();ctx.moveTo(0,cy+.5);ctx.lineTo(cx-r-18,cy+.5);ctx.moveTo(cx+r+18,cy+.5);ctx.lineTo(width,cy+.5);ctx.strokeStyle='#64889f37';if(cx>r+18)ctx.stroke();
  const ocean=ctx.createRadialGradient(cx-r*.32,cy-r*.37,0,cx-r*.17,cy-r*.20,r*1.22);
  ocean.addColorStop(0,'#1b3847');ocean.addColorStop(.58,'#122936');ocean.addColorStop(1,'#071622');
  circle(cx,cy,r);ctx.fillStyle=ocean;ctx.fill();ctx.save();ctx.clip();
  for(const {line,major} of grid){
    ctx.beginPath();let prev=null;
    for(const v of line){
      const q=project(v);
      if(prev && prev[2]*q[2]<0){const f=prev[2]/(prev[2]-q[2]);const x=cx+(prev[0]+f*(q[0]-prev[0]))*r,y=cy-(prev[1]+f*(q[1]-prev[1]))*r; if(q[2]>=0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      if(q[2]>=0){const x=cx+q[0]*r,y=cy-q[1]*r;if(!prev)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      prev=q;
    }
    ctx.strokeStyle=major?'#86c4dd43':'#86b8ce25';ctx.lineWidth=major?.9:.7;ctx.stroke();
  }
  const groups=dotColors.map(()=>[]);
  for(const v of land){
    const [x,y,z]=project(v); if(z<.025)continue;
    const light=clamp((z*.71-x*.39+y*.43+.37)*z**.24,0,1);
    groups[Math.round(light*6)].push(x,y,z);
  }
  for(let i=0;i<groups.length;i++){
    ctx.fillStyle=dotColors[i];const a=groups[i];
    for(let j=0;j<a.length;j+=3){const s=clamp(r*.0057,.85,2.05)*(.62+.38*a[j+2]);ctx.fillRect(cx+a[j]*r-s/2,cy-a[j+1]*r-s/2,s,s);}
  }
  visible=[];
  for(const q of events){
    if(q.time>current)break;
    const [x,y,z]=project(q.xyz); if(z<=0)continue;
    const size=(1.55+(q.mag-4.5)*1.25)*(0.68+0.32*Math.sqrt(z));
    visible.push({q,x:cx+x*r,y:cy-y*r,size,z});
  }
  visible.sort((a,b)=>a.q.mag-b.q.mag);
  ctx.globalCompositeOperation='lighter';
  for(const {q,x,y,size} of visible){
    const g=ctx.createRadialGradient(x,y,0,x,y,size*3.1);
    g.addColorStop(0,`rgba(${q.color},.60)`);g.addColorStop(.32,`rgba(${q.color},.25)`);g.addColorStop(1,`rgba(${q.color},0)`);
    circle(x,y,size*3.1);ctx.fillStyle=g;ctx.fill();
  }
  ctx.globalCompositeOperation='source-over';
  for(const {q,x,y,size} of visible){circle(x,y,size);ctx.fillStyle=`rgb(${q.color})`;ctx.fill();if(q.mag>=5.7){circle(x,y,size*.40);ctx.fillStyle='#fff0db';ctx.fill();}}
  for(const {q,born} of ripples){
    const [x,y,z]=project(q.xyz);if(z<=0)continue;
    const f=clamp((now-born)/950,0,1);
    circle(cx+x*r,cy-y*r,3+f*(14+q.mag*2.5));ctx.strokeStyle=`rgba(${q.color},${(1-f)*.68})`;ctx.lineWidth=1.2;ctx.stroke();
  }
  ctx.restore();
  const limb=ctx.createRadialGradient(cx,cy,r-7,cx,cy,r);
  limb.addColorStop(0,'#559bb600');limb.addColorStop(.72,'#559bb622');limb.addColorStop(1,'#81c4da6b');
  circle(cx,cy,r);ctx.fillStyle=limb;ctx.fill();
  const rim=ctx.createLinearGradient(cx-r,cy-r,cx+r,cy+r);
  rim.addColorStop(0,'#a7deee');rim.addColorStop(.45,'#5a95ac');rim.addColorStop(1,'#2c576e');
  circle(cx,cy,r);ctx.strokeStyle=rim;ctx.lineWidth=1.15;ctx.stroke();
  const active=visible.find(o=>o.q===(hover||selected));
  if(active) annotate(active);
  const a=wrap(lon);
  const coord=`${Math.abs(lat).toFixed(1)}°${lat<0?'S':'N'}  ${Math.abs(a).toFixed(1)}°${a<0?'W':'E'}`;
  if($('coords').textContent!==coord)$('coords').textContent=coord;
}
function annotate({q,x,y,size}){
  if(x<5||x>width-5||y<5||y>height-5)return;
  const color=`rgb(${q.color})`, side=x>width-123?-1:1, rise=y<66?1:-1;
  circle(x,y,size+4);ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();
  const elbow=x+side*21,y2=y+rise*21,left=side===1?elbow+12:elbow-65;
  ctx.beginPath();ctx.moveTo(x+side*(size+4)*.71,y+rise*(size+4)*.71);ctx.lineTo(elbow,y2);ctx.lineTo(elbow+side*12,y2);ctx.stroke();
  ctx.fillStyle='#101820';ctx.fillRect(left,y2-11,53,22);ctx.strokeStyle=color;ctx.strokeRect(left+.5,y2-10.5,52,21);
  ctx.font='13px ui-monospace, monospace';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#ffe0d2';ctx.fillText(`M ${q.mag.toFixed(1)}`,left+26.5,y2+.5);
}
function aim(l,p,z){
  vx=vy=0;idle=performance.now()+4000;hover=null;targetZoom=z;
  if(reduce.matches){lon=l;lat=p;zoom=z;flight=null;dirty=true;return;}
  flight={t:performance.now(),l0:lon,p0:lat,z0:zoom,dl:wrap(l-lon),p,z};
}
function changeZoom(factor){flight=null;targetZoom=clamp(targetZoom*factor,.7,2.55);idle=performance.now()+1800;if(reduce.matches)zoom=targetZoom;dirty=true;}
$('plus').onclick=()=>changeZoom(1.22);$('minus').onclick=()=>changeZoom(1/1.22);$('reset').onclick=()=>aim(151,13,1);
canvas.addEventListener('wheel',e=>{e.preventDefault();changeZoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:1),-200,200)*.0015));},{passive:false});
function hit(x,y,reach=13){
  const rect=canvas.getBoundingClientRect();x-=rect.left;y-=rect.top;
  if(Math.hypot(x-cx,y-cy)>r+2)return null;
  let best=null, cost=reach;
  for(const o of visible){const d=Math.hypot(x-o.x,y-o.y);const s=d-o.size*.55;if(s<cost){cost=s;best=o.q;}}
  return best;
}
function pairDistance(){const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});flight=null;targetZoom=zoom;hover=null;vx=vy=0;dirty=true;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){multi=false;grab={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,time:performance.now(),last:0,moved:false};}
  if(pointers.size===2){multi=true;pinch={d:Math.max(1,pairDistance()),zoom};}
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)){
    if(pointers.size||e.pointerType==='touch')return;
    const q=hit(e.clientX,e.clientY,6); if(q!==hover){hover=q;dirty=true;}canvas.style.cursor=q?'pointer':'';return;
  }
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size===2){zoom=targetZoom=clamp(pinch.zoom*pairDistance()/pinch.d,.7,2.55);dirty=true;return;}
  if(!grab||grab.id!==e.pointerId||multi)return;
  let x=e.clientX,y=e.clientY;
  if(!grab.moved&&Math.hypot(x-grab.x0,y-grab.y0)<4)return;
  const now=performance.now(), dt=Math.max(9,now-grab.time), scale=58/r;
  const dx=(grab.x-x)*scale,dy=(y-grab.y)*scale;
  lon=wrap(lon+dx);lat=clamp(lat+dy,-86,86);
  vx=clamp(.38*vx+.62*dx/dt,-.48,.48);vy=clamp(.38*vy+.62*dy/dt,-.48,.48);
  Object.assign(grab,{x,y,time:now,last:now,moved:true});dirty=true;
});
function release(e){
  if(!pointers.delete(e.pointerId))return;
  pinch=null;if(pointers.size)return;
  canvas.classList.remove('dragging');canvas.style.cursor='';idle=performance.now()+1900;
  if(grab&&!multi&&!grab.moved&&e.type==='pointerup'){const q=hit(e.clientX,e.clientY,e.pointerType==='touch'?13:8);if(q)showEvent(q,true);}
  if(multi||!grab||performance.now()-grab.last>100||reduce.matches)vx=vy=0;
  grab=null;
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release);
canvas.addEventListener('pointerleave',()=>{if(hover){hover=null;dirty=true;}canvas.style.cursor='';});
canvas.addEventListener('keydown',e=>{
  const moves={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,10],ArrowDown:[0,-10]};
  if(moves[e.key]){const [x,y]=moves[e.key];aim((flight?flight.l0+flight.dl:lon)+x,clamp((flight?flight.p:lat)+y,-86,86),targetZoom);}
  else if(e.key==='+'||e.key==='=')changeZoom(1.22);
  else if(e.key==='-')changeZoom(1/1.22);
  else if(e.key==='Enter'){const b=canvas.getBoundingClientRect();const q=hit(b.left+cx,b.top+cy,Math.max(25,r*.9));if(q)showEvent(q,true);}
  else if(e.key==='Home')aim(151,13,1);
  else return;
  e.preventDefault();
});
const counts=Array(30).fill(0);
for(const q of events) counts[clamp(Math.floor((q.time-start)/DAY),0,29)]++;
const max=Math.ceil(Math.max(...counts)/10)*10;
$('axisMax').textContent=max;
const bars=counts.map((n,i)=>{
  const bar=document.createElement('div');bar.className='bar';bar.style.setProperty('--height',`${n/max*100}%`);
  $('bars').append(bar);return bar;
});
for(let i=0;i<=6;i++){const tick=document.createElement('span');tick.textContent=date.format(i===6?events.at(-1).time:start+i*5*DAY);$('ticks').append(tick);}
let current=end, playing=false, ripples=[], next=events.length, lastReadout='';
const scrub=$('scrub'), clock=$('clock'), dayTip=$('dayTip');
scrub.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'||e.buttons)return;
  const box=scrub.getBoundingClientRect(),x=e.clientX-box.left;
  const i=clamp(Math.floor(x/box.width*30),0,29);
  const from=start+i*DAY, to=from+DAY;
  dayTip.textContent=`${counts[i]} earthquakes\n${date.format(from)} ${hm(from)} – ${date.format(to)} ${hm(to)} UTC`;
  const half=Math.min(155,box.width/2);
  dayTip.style.left=`${clamp(x,half,box.width-half)}px`;
  dayTip.hidden=false;
});
for(const type of ['pointerleave','pointerdown','blur'])scrub.addEventListener(type,()=>{dayTip.hidden=true;});
function setTime(t, now){
  t=clamp(t,start,end);current=t;dirty=true;
  if(now){while(next<events.length&&events[next].time<=t){if(!reduce.matches)ripples.push({q:events[next],born:now});next++;}}
  else{next=0;while(next<events.length&&events[next].time<=t)next++;ripples=[];}
  const seconds=Math.round((t-start)/1000), f=(t-start)/(end-start);
  scrub.value=seconds;
  $('cursor').style.left=`${f*100}%`;
  const label=t===end?'Full month · UTC':`${date.format(t)} · ${hm(t)} UTC`;
  if(label!==lastReadout){clock.textContent=label;clock.dateTime=new Date(t).toISOString();scrub.setAttribute('aria-valuetext',`${label}, ${next} earthquakes so far`);lastReadout=label;}
  for(let i=0;i<30;i++)bars[i].classList.toggle('future',i>Math.floor(f*30));
  const view=t===end?'All 30 days':`${next} / ${events.length} earthquakes`;
  if($('viewText').textContent!==view)$('viewText').textContent=view;
}
function pause(){playing=false;$('playText').textContent='Play';$('playIcon').setAttribute('d','M4 2l10 6-10 6z');}
function toggle(){
  if(playing){pause();return;}
  if(current>=end){setTime(start);next=0;}
  playing=true;$('playText').textContent='Pause';$('playIcon').setAttribute('d','M4 2h3v12H4zm5 0h3v12H9z');
}
$('play').onclick=toggle;
scrub.addEventListener('input',()=>{pause();setTime(start+Number(scrub.value)*1000);});
scrub.addEventListener('keydown',e=>{
  const steps={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-24,PageUp:24};
  if(steps[e.key]){e.preventDefault();pause();setTime(current+steps[e.key]*DAY/24);}
});
window.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!(e.target instanceof HTMLElement&&e.target.closest('button,textarea,[contenteditable]'))){e.preventDefault();toggle();}
});
showEvent(selected,false);setTime(end);
let previous=performance.now();
function frame(now){
  const dt=clamp(now-previous,0,48);previous=now;
  if(flight){
    const f=reduce.matches?1:clamp((now-flight.t)/820,0,1),e=f*f*(3-2*f);
    lon=wrap(flight.l0+flight.dl*e);lat=flight.p0+(flight.p-flight.p0)*e;zoom=flight.z0+(flight.z-flight.z0)*e;dirty=true;
    if(f>=1)flight=null;
  }else if(!pointers.size){
    if(!reduce.matches&&(Math.abs(vx)+Math.abs(vy)>.003)){
      lon=wrap(lon+vx*dt);lat=clamp(lat+vy*dt,-86,86);const decay=Math.exp(-dt/205);vx*=decay;vy*=decay;dirty=true;
    }else if(!reduce.matches&&!hover&&now>idle){lon=wrap(lon+dt*.00165);dirty=true;}
    if(Math.abs(zoom-targetZoom)>.0005){zoom=reduce.matches?targetZoom:zoom+(targetZoom-zoom)*(1-Math.exp(-dt/95));dirty=true;}
  }
  if(playing){setTime(current+dt*DAY/1050,now);if(current>=end)pause();}
  if(ripples.length){ripples=ripples.filter(o=>now-o.born<950&&!reduce.matches);dirty=true;}
  if(dirty)draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
