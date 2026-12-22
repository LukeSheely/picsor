const $ = id => document.getElementById(id);
const sky = $('sky'), sparkle = $('sparkles'), figure = $('figure');
const ctx = sky.getContext('2d'), fx = sparkle.getContext('2d'), detailCtx = figure.getContext('2d');
const D = Math.PI / 180, TAU = 2 * Math.PI;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const mod = (n, m) => ((n % m) + m) % m;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const vec = (ra, dec) => [Math.cos(dec * D) * Math.cos(ra * D), Math.cos(dec * D) * Math.sin(ra * D), Math.sin(dec * D)];
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const norm = v => {const l = Math.hypot(...v); return v.map(n => n/l);};
function color(bv) {
  const palette = [[-.35,174,202,255],[0,205,222,255],[.42,243,242,249],[.75,255,239,205],[1.22,255,207,155],[1.8,255,169,117]];
  bv = Number.isFinite(bv) ? bv : .55;
  for (let i=1;i<palette.length;i++) if (bv<=palette[i][0] || i===palette.length-1) {
    const a=palette[i-1], b=palette[i], k=clamp((bv-a[0])/(b[0]-a[0]),0,1);
    return a.slice(1).map((v,j)=>Math.round(v+(b[j+1]-v)*k)).join(',');
  }
}
const stars = STARS.map(([ra,dec,mag,bv,name],i) => ({v:vec(ra,dec),mag,name,rgb:color(bv),i}));
const named = stars.filter(s => s.name).sort((a,b) => a.mag-b.mag);
const positions = new Map();
const unique = ([ra,dec]) => {
  const key = `${ra},${dec}`;
  if (!positions.has(key)) positions.set(key,vec(ra,dec));
  return positions.get(key);
};
const constellations = CONSTELLATIONS.map(([id,name,ra,dec],i) => {
  const v=vec(ra,dec), matches=CONSTELLATION_LINES.filter(row=>row[0]===id);
  const raw=(matches.length===1?matches[0]:matches[name.endsWith('Cauda')?1:0])?.[1] || [];
  const lines=raw.map(line=>line.map(unique)), nodes=[...new Set(lines.flat())];
  const arcs=lines.map(line=>{
    const arc=[line[0]];
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],steps=Math.max(1,Math.ceil(Math.acos(clamp(dot(a,b),-1,1))/(3*D)));
      for(let j=1;j<=steps;j++) arc.push(j===steps?b:norm(a.map((x,k)=>x+(b[k]-x)*j/steps)));
    }
    return arc;
  });
  return {id,name,v,ra,dec,i,lines,nodes,arcs,brightest:null};
});
// The catalog has line vertices, not membership boundaries. Resolve shared
// vertices by proximity to the catalog's constellation label coordinates.
const matchLimit=Math.cos(.12*D);
for(const s of named){
  let closest=null, score=-Infinity;
  for(const c of constellations){
    if(!c.nodes.some(n=>dot(n,s.v)>matchLimit))continue;
    const proximity=dot(c.v,s.v);
    if(proximity>score){closest=c;score=proximity;}
  }
  if(closest&&!closest.brightest)closest.brightest=s;
}
let selected=constellations.find(c=>c.id==='Ori'), hovered=null;
let t=240, angle=0, playing=false, last=0, stepped=0, frame=0, dirty=true;
let W=0,C=0,R=0,dpr=1, plotted=[], labels=[], glints=[], gridLabels=[];
let locationLat=48.78, locationLon=-121.81, day='2026-12-22';
const localFormatter=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'long',year:'numeric',timeZone:'UTC'});
const dateAt = minutes => new Date(Date.parse(`${day}T18:00:00Z`) + minutes*60000);
function site() {
  const local=dateAt(t), jd=(+local+8*3600000)/86400000+2440587.5;
  const days=jd-2451545, century=days/36525;
  const lst=mod(280.46061837+360.98564736629*days+.000387933*century**2-century**3/38710000+locationLon,360)*D;
  const lat=locationLat*D, sl=Math.sin(lst), cl=Math.cos(lst), sp=Math.sin(lat), cp=Math.cos(lat);
  return {east:[-sl,cl,0],north:[-sp*cl,-sp*sl,cp],up:[cp*cl,cp*sl,sp]};
}
function projector() {
  const {east,north,up}=site(), ca=Math.cos(angle),sa=Math.sin(angle);
  return v=>{
    const e=dot(east,v), n=dot(north,v), u=dot(up,v), h=Math.hypot(e,n);
    const r=h<1e-9?0:(Math.atan2(h,u)/(Math.PI/2))*R/h;
    return {x:C+r*(-e*ca+n*sa),y:C+r*(-n*ca-e*sa),u};
  };
}
function sizeCanvas(canvas,g,w,h) {
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  g.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
}
function resize() {
  W=sky.getBoundingClientRect().width;if(!W)return;
  dpr=window.devicePixelRatio||1;
  C=W/2;R=C-(W<440?29:42);
  sizeCanvas(sky,ctx,W,W);sizeCanvas(sparkle,fx,W,W);
  const rect=figure.getBoundingClientRect();sizeCanvas(figure,detailCtx,rect.width,rect.height);
  renderDetail();invalidate();
}
const circle=(g,x,y,r)=>{g.beginPath();g.arc(x,y,r,0,TAU);};
const line=(g,x,y,x2,y2)=>{g.moveTo(x,y);g.lineTo(x2,y2);};
function ringPoint(a,r){return [C-Math.sin(a-angle)*r,C-Math.cos(a-angle)*r];}
function drawGrid() {
  ctx.clearRect(0,0,W,W);
  gridLabels=[];
  const dome=ctx.createRadialGradient(C*.82,C*.66,0,C,C,R*1.08);
  dome.addColorStop(0,'#192944');dome.addColorStop(.65,'#101e33');dome.addColorStop(1,'#0a1424');
  circle(ctx,C,C,R);ctx.fillStyle=dome;ctx.fill();
  circle(ctx,C,C,R+8);ctx.strokeStyle='#8a7249';ctx.lineWidth=.7;ctx.stroke();
  circle(ctx,C,C,R+10.6);ctx.strokeStyle='#675538';ctx.lineWidth=.55;ctx.stroke();
  for(let a=0;a<360;a+=2){
    const major=a%10===0, mid=a%5===0;
    ctx.beginPath();line(ctx,...ringPoint(a*D,R+(major?0:mid?2:4.5)),...ringPoint(a*D,R+7.7));
    ctx.strokeStyle=major?'#c1a36c':mid?'#947d55':'#6f624c';ctx.lineWidth=major?.85:.58;ctx.stroke();
  }
  circle(ctx,C,C,R);ctx.strokeStyle='#bf9e62';ctx.lineWidth=.95;ctx.stroke();
  const cardinals={0:'N',90:'E',180:'S',270:'W'};
  ctx.textAlign='center';ctx.textBaseline='middle';
  const step=W<440?30:15;
  for(let a=0;a<360;a+=step){
    const card=cardinals[a], [x,y]=ringPoint(a*D,R+(card?(W<440?20:26):(W<440?19:23)));
    ctx.font=card?`bold ${W<440?16:20}px Georgia`:'13px Georgia';
    ctx.fillStyle=card?'#f0d49c':'#bca47d';ctx.fillText(card||`${a}°`,x,y);
  }
  ctx.strokeStyle='#8ba3cc30';ctx.lineWidth=.66;
  for(const f of [1/3,2/3]){circle(ctx,C,C,R*f);ctx.stroke();}
  ctx.beginPath();
  for(let i=0;i<360;i+=30)line(ctx,...ringPoint(i*D,8),...ringPoint(i*D,R));
  ctx.stroke();
  ctx.strokeStyle='#9fb0c480';ctx.beginPath();line(ctx,C-4,C,C+4,C);line(ctx,C,C-4,C,C+4);ctx.stroke();
  if(W>=440){
    ctx.font='13px Georgia';ctx.fillStyle='#8f9fb6';ctx.textAlign='left';
    for(const alt of [60,30]){
      const [x,y]=ringPoint(0,R*(1-alt/90)), text=`${alt}°`;
      ctx.fillText(text,x+5,y+8);
      gridLabels.push({l:x+2,r:x+8+ctx.measureText(text).width,t:y,b:y+16});
    }
  }
}
function segment(g,s){line(g,s[0].x,s[0].y,s[1].x,s[1].y);}
function drawLines(groups,active){
  for(const group of groups){
    const hot=group.c===active;
    ctx.beginPath();for(const s of group.segments)segment(ctx,s);
    ctx.lineJoin='round';ctx.lineCap='round';
    if(hot){ctx.strokeStyle='#f3c87f2a';ctx.lineWidth=4.4;ctx.stroke();}
    ctx.strokeStyle=hot?'#f3cb83':'#bd9d627d';ctx.lineWidth=hot?1.45:.75;ctx.stroke();
    if(hot)for(const p of group.nodes){circle(ctx,p.x,p.y,2.25);ctx.fillStyle='#f1ce99';ctx.fill();}
  }
}
function locateLabels(starPoints, groups, active){
  const boxes=[...gridLabels], result=[];
  const compact=W<440, maxStars=compact?10:20;
  const obstacles=starPoints.filter(p=>p.s.mag<2.3);
  const fits=(box)=>{
    for(const x of [box.l,box.r])for(const y of [box.t,box.b])if(Math.hypot(x-C,y-C)>R-3)return false;
    if(boxes.some(b=>box.l<b.r&&box.r>b.l&&box.t<b.b&&box.b>b.t))return false;
    return !obstacles.some(p=>p.x>box.l-2&&p.x<box.r+2&&p.y>box.t-2&&p.y<box.b+2);
  };
  const place=(name,p,font,ink,c,isStar)=>{
    ctx.font=font;
    const w=ctx.measureText(name).width/2, h=font.includes('17px')?9:7.5;
    const offsets=isStar?[[w+7,-7],[-w-7,-7],[w+7,10],[-w-7,10],[0,-15],[0,16]]:
      [[0,0],[0,-13],[0,14],[w*.5+6,-12],[-w*.5-6,-12],[w*.5+6,13],[-w*.5-6,13],[0,-25],[0,26],[w+11,0],[-w-11,0],[0,-36],[0,36],[w*.5,32],[-w*.5,-32]];
    for(const [dx,dy] of offsets){
      const x=p.x+dx,y=p.y+dy, b={l:x-w-3,r:x+w+3,t:y-h,b:y+h};
      if(fits(b)){boxes.push(b);result.push({name,x,y,font,ink,c,b});return true;}
    }
    return false;
  };
  const groupLabel=(g,hot)=>{
    const anchor=g.anchor;
    const p=anchor.u>.04?anchor:g.center;
    const font=hot?'bold italic 17px Georgia':compact?'italic 13px Georgia':'italic 14px Georgia';
    const ink=hot?'#ffe1a5':'#dac39e';
    const drawAt=q=>place(g.c.name,q,font,ink,g.c,false);
    if(hot&&compact&&p===anchor&&g.center){
      if(drawAt({x:p.x*.65+g.center.x*.35,y:p.y*.65+g.center.y*.35}))return;
    }
    if(p)drawAt(p);
  };
  const focus=groups.find(g=>g.c===active);
  if(focus)groupLabel(focus,true);
  let count=0;
  for(const p of starPoints){
    if(!p.s.name || (p.s.mag>(compact?1.65:2.05) && p.s.name!=='Polaris' && p.s!==active?.brightest))continue;
    if(place(p.s.name,p,'13px Georgia','#e0e7f2',null,true))count++;
    if(count>=maxStars)break;
  }
  const ordered=groups.filter(g=>g!==focus).sort((a,b)=>b.nodes.length-a.nodes.length);
  for(const g of ordered)groupLabel(g,false);
  if(focus)result.sort((a,b)=>(a.c===active)-(b.c===active));
  return result;
}
function render() {
  if(!W)return;
  const p=projector(), active=hovered||selected;
  drawGrid();
  ctx.save();circle(ctx,C,C,R-.7);ctx.clip();
  plotted=[];
  const linePoints=new Map();
  const memo=v=>{if(!linePoints.has(v))linePoints.set(v,p(v));return linePoints.get(v);};
  for(const c of constellations){
    const segments=[];
    for(const arc of c.arcs){
      let a=memo(arc[0]);
      for(let i=1;i<arc.length;i++){
        const b=memo(arc[i]);
        if(a.u>=0||b.u>=0)segments.push([a,b]);
        a=b;
      }
    }
    if(!segments.length)continue;
    const nodes=c.nodes.map(memo).filter(n=>n.u>=0);
    const center=nodes.length?{x:nodes.reduce((n,q)=>n+q.x,0)/nodes.length,y:nodes.reduce((n,q)=>n+q.y,0)/nodes.length}:null;
    plotted.push({c,segments,nodes,center,anchor:p(c.v)});
  }
  drawLines(plotted.filter(g=>g.c!==active),active);
  drawLines(plotted.filter(g=>g.c===active),active);
  const starPoints=[];glints=[];
  for(const s of stars){
    if(s.mag>(W<440?5.55:6.05))continue;
    const q=p(s.v);if(q.u<=0)continue;
    const {x,y}=q, r=clamp((3.65-s.mag)*.41+.54,.53,2.6)*(W<440?.88:1);
    const amount=clamp(1.07-(s.mag-1)*.129,.32,1)*(.65+.35*clamp(q.u*10,0,1));
    starPoints.push({...q,s});
    if(s.mag<2.5){
      const glow=r*(s.mag<1?5:3.5)+2;
      const grad=ctx.createRadialGradient(x,y,0,x,y,glow);
      grad.addColorStop(0,`rgba(${s.rgb},${s.mag<1?.43:.26})`);
      grad.addColorStop(.28,`rgba(${s.rgb},.14)`);grad.addColorStop(1,`rgba(${s.rgb},0)`);
      circle(ctx,x,y,glow);ctx.fillStyle=grad;ctx.fill();
      if(s.mag<1.4)glints.push({x,y,r,s});
    }
    circle(ctx,x,y,r);ctx.fillStyle=`rgba(${s.rgb},${amount})`;ctx.fill();
    if(s.mag<.1){ctx.fillStyle='#fff5e0';circle(ctx,x,y,r*.48);ctx.fill();}
  }
  labels=locateLabels(starPoints,plotted,active);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  for(const l of labels){
    ctx.font=l.font;ctx.strokeStyle='#0e1a2bee';ctx.lineWidth=3.5;ctx.strokeText(l.name,l.x,l.y);
    ctx.fillStyle=l.ink;ctx.fillText(l.name,l.x,l.y);
  }
  ctx.restore();
}
function twinkle(ms){
  if(!W)return;
  fx.clearRect(0,0,W,W);fx.save();circle(fx,C,C,R-.8);fx.clip();
  for(const {x,y,r,s} of glints){
    const strength=reduced.matches?.48:.47+.16*Math.sin(ms*.0019+s.i*1.83)+.08*Math.sin(ms*.0041+s.i);
    const size=r*(s.mag<.9?2.6:1.75);
    fx.beginPath();line(fx,x-size,y,x+size,y);line(fx,x,y-size,x,y+size);
    fx.lineWidth=.65;fx.strokeStyle=`rgba(${s.rgb},${strength})`;fx.stroke();
    circle(fx,x,y,r*.54);fx.fillStyle=`rgba(255,250,234,${strength})`;fx.fill();
  }
  fx.restore();
}
function renderDetail(){
  const c=hovered||selected;
  $('figure-id').textContent=c.id;
  $('figure-name').textContent=c.name;
  $('figure-star').textContent=c.brightest?.name||'Not named in data';
  const {width:w,height:h}=figure.getBoundingClientRect();if(!w||!h)return;
  detailCtx.clearRect(0,0,w,h);
  const ra=c.ra*D, dec=c.dec*D, e=[-Math.sin(ra),Math.cos(ra),0];
  const n=[-Math.sin(dec)*Math.cos(ra),-Math.sin(dec)*Math.sin(ra),Math.cos(dec)];
  const points=c.nodes.map(v=>[-dot(v,e),-dot(v,n)]);if(!points.length)return;
  const xs=points.map(v=>v[0]),ys=points.map(v=>v[1]);
  const xl=Math.min(...xs),xh=Math.max(...xs),yl=Math.min(...ys),yh=Math.max(...ys);
  const scale=Math.min((w-15)/Math.max(xh-xl,.02),(h-16)/Math.max(yh-yl,.02));
  const locate=v=>[w*.5+(-dot(v,e)-(xl+xh)*.5)*scale,h*.5+(-dot(v,n)-(yl+yh)*.5)*scale];
  detailCtx.strokeStyle='#c5a367';detailCtx.lineWidth=.8;
  for(const path of c.lines){detailCtx.beginPath();path.forEach((v,i)=>detailCtx[i?'lineTo':'moveTo'](...locate(v)));detailCtx.stroke();}
  for(const v of c.nodes){
    const [x,y]=locate(v), isBright=c.brightest&&dot(v,c.brightest.v)>matchLimit;
    circle(detailCtx,x,y,isBright?2.6:1.35);detailCtx.fillStyle=isBright?'#fff0cc':'#e3c695';detailCtx.fill();
    if(isBright){detailCtx.beginPath();line(detailCtx,x-5,y,x+5,y);line(detailCtx,x,y-5,x,y+5);detailCtx.stroke();}
  }
}
function updateClock(){
  const minute=Math.floor(t), local=dateAt(minute);
  const text=local.toISOString().slice(11,16);
  if($('clock').textContent!==text){$('clock').textContent=text;$('time').value=minute;$('time').setAttribute('aria-valuetext',text+(minute>=360?' next day':''));}
  $('time').style.setProperty('--fill',`${t/7.2}%`);
  const dateText=localFormatter.format(local);
  if($('plate-date').textContent!==dateText)$('plate-date').textContent=dateText;
  $('plate-date').dateTime=local.toISOString().split('T')[0];
}
function invalidate(){dirty=true;wake();}
function wake(){if(!frame)frame=requestAnimationFrame(tick);}
function tick(now){
  frame=0;
  if(playing){
    const elapsed=Math.max(0,Math.min(now-last,50));
    if(!reduced.matches || now-stepped>=300){
      t+=(reduced.matches?300:elapsed)*.034;
      if(t>720)t=0;
      updateClock();dirty=true;stepped=now;
    }
  }
  last=now;
  if(dirty){render();dirty=false;}
  twinkle(now);
  if(playing||!reduced.matches)wake();
}
function togglePlay(){
  playing=!playing;last=stepped=performance.now();
  $('play').classList.toggle('playing',playing);
  $('play').setAttribute('aria-label',playing?'Pause time':'Play time');
  wake();
}
$('play').addEventListener('click',togglePlay);
$('time').addEventListener('input',e=>{if(playing)togglePlay();t=+e.target.value;updateClock();invalidate();});
$('date').addEventListener('input',e=>{if(e.target.validity.valid&&e.target.value){day=e.target.value;updateClock();invalidate();}});
$('date').addEventListener('blur',e=>{if(!e.target.value||!e.target.validity.valid)e.target.value=day;});
for(const [id,min,max] of [['lat',-90,90],['lon',-180,180]]){
  const input=$(id);
  function update(){
    if(!Number.isFinite(input.valueAsNumber)||input.valueAsNumber<min||input.valueAsNumber>max)return;
    if(id==='lat')locationLat=input.valueAsNumber;else locationLon=input.valueAsNumber;
    const coords=(n,a,b)=>`${Math.abs(n).toFixed(2)}° ${n<0?b:a}`;
    $('coordinates').textContent=`${coords(locationLat,'N','S')}  ·  ${coords(locationLon,'E','W')}`;
    invalidate();
  }
  input.addEventListener('input',update);
  input.addEventListener('change',()=>{
    const value=Number.isFinite(input.valueAsNumber)?clamp(input.valueAsNumber,min,max):id==='lat'?locationLat:locationLon;
    input.value=value.toFixed(2);update();
  });
  input.addEventListener('blur',()=>{if(!Number.isFinite(input.valueAsNumber))input.value=(id==='lat'?locationLat:locationLon).toFixed(2);});
}
$('orient').addEventListener('click',()=>{angle=0;invalidate();});
function distance(p,a,b){
  const x=b.x-a.x,y=b.y-a.y,k=clamp(((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1),0,1);
  return Math.hypot(p.x-a.x-k*x,p.y-a.y-k*y);
}
function hit(p,touch){
  if(Math.hypot(p.x-C,p.y-C)>R)return null;
  const label=labels.find(l=>l.c&&p.x>=l.b.l&&p.x<=l.b.r&&p.y>=l.b.t&&p.y<=l.b.b);
  if(label)return label.c;
  let score=touch?15:10,best=null;
  for(const g of plotted)for(const s of g.segments){const d=distance(p,...s);if(d<score){score=d;best=g.c;}}
  return best;
}
function setHover(c){
  if(hovered===c)return;
  const old=hovered||selected;hovered=c;
  sky.classList.toggle('target',!!c);
  if(old!==(hovered||selected)){renderDetail();invalidate();}
}
function select(c){selected=c;hovered=null;sky.classList.remove('target');renderDetail();invalidate();}
function point(e){const r=sky.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
let drag=null;
sky.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  const p=point(e);drag={p,start:angle,id:e.pointerId,moved:false};
  sky.setPointerCapture(e.pointerId);
});
sky.addEventListener('pointermove',e=>{
  if(!e.isPrimary)return;
  const p=point(e);
  if(drag){
    const dx=p.x-drag.p.x,dy=p.y-drag.p.y;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    drag.moved=true;sky.classList.add('dragging');setHover(null);
    const a=drag.p, outside=Math.hypot(a.x-C,a.y-C)>R*.32;
    angle=drag.start+(outside?Math.atan2(p.y-C,p.x-C)-Math.atan2(a.y-C,a.x-C):dx*.012);
    invalidate();
  }else if(e.pointerType!=='touch')setHover(hit(p,false));
});
function endDrag(e,cancel){
  if(!drag||drag.id!==e.pointerId)return;
  if(!cancel&&!drag.moved){const c=hit(point(e),e.pointerType==='touch');if(c)select(c);}
  drag=null;sky.classList.remove('dragging');
}
sky.addEventListener('pointerup',e=>endDrag(e,false));
sky.addEventListener('pointercancel',e=>endDrag(e,true));
sky.addEventListener('lostpointercapture',e=>endDrag(e,true));
sky.addEventListener('pointerleave',()=>{if(!drag)setHover(null);});
sky.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();angle+=(e.key==='ArrowRight'?1:-1)*10*D;invalidate();
  }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault();const list=plotted.map(g=>g.c).sort((a,b)=>a.name.localeCompare(b.name));
    if(list.length){const i=list.indexOf(hovered||selected);select(list[i<0?0:mod(i+(e.key==='ArrowDown'?1:-1),list.length)]);}
  }else if(e.key==='Home'){e.preventDefault();angle=0;invalidate();}
});
window.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.target.closest('button,input:not([type=range]),select,textarea,[contenteditable]')){e.preventDefault();togglePlay();}
});
reduced.addEventListener('change',invalidate);
new ResizeObserver(resize).observe($('dial'));
window.addEventListener('resize',resize);
updateClock();resize();
