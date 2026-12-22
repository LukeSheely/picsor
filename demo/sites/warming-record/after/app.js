'use strict';

const $ = id => document.getElementById(id);
const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const years = TEMPERATURE.map(([year, ...values]) => {
  const measured = values.flatMap((v, m) => v === null ? [] : [{v, m}]);
  const peak = measured.reduce((a, b) => b.v > a.v ? b : a);
  return {year, values, measured, peak, average: measured.reduce((sum, p) => sum + p.v, 0) / measured.length};
});
const last = years.length - 1;
const firstYear = years[0].year;
const latest = years[last];
const allValues = years.flatMap(y => y.measured.map(p => p.v));
const annualMin = Math.min(...years.map(y => y.average));
const annualMax = Math.max(...years.map(y => y.average));
const stops = [[annualMin,[30,75,122]],[-.35,[54,112,158]],[-.15,[113,161,187]],[0,[207,202,188]],[.18,[222,174,124]],[.48,[218,127,71]],[.76,[191,67,44]],[1.02,[157,36,39]],[annualMax,[114,21,42]]];
const mix = (a,b,t) => a + (b-a)*t;
const clamp = (v,min,max) => Math.max(min, Math.min(max,v));
function color(value) {
  const end = stops.findIndex(([v]) => v >= value);
  if (end < 1) return `rgb(${stops[end < 0 ? stops.length - 1 : 0][1].join(',')})`;
  const [x,a] = stops[end-1], [y,b] = stops[end];
  return `rgb(${a.map((c,i) => Math.round(mix(c,b[i],(value-x)/(y-x)))).join(',')})`;
}
for (const y of years) y.color = color(y.average);
const fmt = v => {
  const magnitude = Math.abs(v).toFixed(2);
  return `${Number(magnitude) ? (v < 0 ? '−' : '+') : ''}${magnitude}°C`;
};
const keyPos = v => `${(v-annualMin)/(annualMax-annualMin)*100}%`;
$('key-bar').style.background = `linear-gradient(to right,${stops.map(([v]) => `${color(v)} ${keyPos(v)}`).join(',')})`;
for (const [value, align] of [[annualMin,0],[0,50],[annualMax,100]]) {
  const label = document.createElement('span');
  label.textContent = value === 0 ? '0°C' : fmt(value);
  label.style.left = keyPos(value);
  label.style.transform = `translateX(-${align}%)`;
  $('key-labels').append(label);
}
$('range').textContent = `${firstYear}–${latest.year}`;
$('coverage').textContent = `${latest.year}: ${latest.measured.length} of ${months.length} months available`;
const tickYears = [firstYear, ...Array.from({length: last + 1}, (_, i) => years[i].year).filter(y => y % 25 === 0 && y > firstYear + 8 && y < latest.year - 8), latest.year];
for (const [i,y] of tickYears.entries()) {
  const el = document.createElement('span');
  el.textContent = y;
  if (i === tickYears.length - 1) el.style.right = '0';
  else if (i === 0) el.style.left = '0';
  else {el.style.left = `${(y-firstYear)/last*100}%`; el.style.transform = 'translateX(-50%)';}
  $('ticks').append(el);
}

const plot = $('plot'), stripes = $('stripes');
const pc = plot.getContext('2d'), sc = stripes.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const paper = '#f8f5ee', ink = '#211e1a', muted = '#56534c';
const ringValues = [0,1,1.5];
let visible = reduced.matches ? last : 0;
let playback = reduced.matches ? null : {at: performance.now(), from: 0, duration: 660, intro: true};
let paused = false, hover = null, pinned = null, keyboard = null;
let morph = 0, transition = null, target = 0;
let queued = false, layout = null, stripeW = 0, stripeH = 0;
const active = () => hover ?? keyboard ?? pinned ?? Math.floor(visible);

function fit(canvas,ctx) {
  const {width:w,height:h} = canvas.getBoundingClientRect();
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(w*dpr);
  canvas.height = Math.round(h*dpr);
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  return [w,h];
}
function resize() {
  const [w,h] = fit(plot,pc);
  [stripeW,stripeH] = fit(stripes,sc);
  const R = Math.max(20,Math.min(h/2-27,w/2-36));
  layout = {w,h,cx:w/2,cy:h/2,R,left:53,right:w-14,top:20,bottom:h-29};
  request();
}
const minR = Math.min(...allValues) - .37, maxR = Math.max(...allValues) + .05;
const yMin = Math.floor(Math.min(...allValues)*2)/2;
const yMax = Math.ceil(Math.max(...allValues)*2)/2;
const lastMonth = last*12 + latest.measured.at(-1).m;
const angle = m => m*Math.PI/6 - Math.PI/2;
const radius = v => (v-minR)/(maxR-minR)*layout.R;
function radial(m,v) {
  const a = angle(m), r = radius(v);
  return [layout.cx+Math.cos(a)*r,layout.cy+Math.sin(a)*r];
}
function cartesian(i,m,v) {
  return [mix(layout.left,layout.right,(12*i+m)/lastMonth),mix(layout.bottom,layout.top,(v-yMin)/(yMax-yMin))];
}
function point(i,m,v) {
  const p = radial(m,v);
  if (!morph) return p;
  const q = cartesian(i,m,v);
  return [mix(p[0],q[0],morph),mix(p[1],q[1],morph)];
}
function line(a,b) {pc.beginPath();pc.moveTo(...a);pc.lineTo(...b);pc.stroke();}
function radialGrid(alpha, labels) {
  const {cx,cy,R} = layout;
  pc.save();pc.globalAlpha = alpha;
  pc.textAlign = 'center';pc.textBaseline = 'middle';pc.font = '13px Arial';
  if (!labels) {
    pc.lineWidth = 1;pc.strokeStyle = '#e4ded3';
    for(let m=0;m<12;m++) line(radial(m,minR+.28),[cx+Math.cos(angle(m))*(R+5),cy+Math.sin(angle(m))*(R+5)]);
    for (const value of ringValues) {
      pc.beginPath();pc.arc(cx,cy,radius(value),0,2*Math.PI);
      pc.strokeStyle = value === 0 ? '#968f83' : '#c1b7a8';
      pc.setLineDash(value === 0 ? [] : [2,4]);pc.stroke();
    }
  } else {
    pc.fillStyle = muted;
    for(let m=0;m<12;m++) {
      const a = angle(m);
      pc.fillText(months[m].slice(0,3),cx+Math.cos(a)*(R+20),cy+Math.sin(a)*(R+17));
    }
    for (const value of ringValues) {
      const [x,y] = radial(1.68,value), label = value === 0 ? '0°C' : `+${value}°C`;
      const width = pc.measureText(label).width;
      pc.fillStyle=paper;pc.fillRect(x-width/2-3,y-8,width+6,16);
      pc.fillStyle=ink;pc.fillText(label,x,y+.5);
    }
  }
  pc.restore();
}
function linearGrid(alpha, labels) {
  pc.save();pc.globalAlpha=alpha;pc.font='13px Arial';pc.textBaseline='middle';
  if (!labels) {
    for (let v = yMin;v<=yMax;v+=.5) {
      const [,y] = cartesian(0,0,v);
      pc.strokeStyle=v === 0 ? '#968f83' : '#dcd5c8';
      pc.setLineDash(v === 0 ? [] : [2,4]);
      line([layout.left,y],[layout.right,y]);
    }
  } else {
    pc.fillStyle=muted;pc.textAlign='right';
    for (let v = yMin;v<=yMax;v+=.5) {
      const [,y] = cartesian(0,0,v);
      pc.fillText(`${v>0?'+':v<0?'−':''}${Math.abs(v)}°C`,layout.left-7,y);
    }
    const ticks = layout.w < 460 ? [firstYear,1950,latest.year] : tickYears;
    for (const [n,y] of ticks.entries()) {
      const x = y === latest.year ? layout.right : cartesian(y-firstYear,0,0)[0];
      pc.textAlign = n===0?'left':n===ticks.length-1?'right':'center';
      pc.fillText(y,x,layout.bottom+15);
    }
  }
  pc.restore();
}
function trace(i,opacity,width,dashed=false,joinNext=false,highlight=false) {
  const y = years[i];
  pc.globalAlpha=opacity;pc.strokeStyle=y.color;pc.fillStyle=y.color;pc.lineWidth=width;
  pc.setLineDash(dashed ? [5,4] : []);
  pc.beginPath();
  const segment = (m,a,b) => {
    const steps = morph === 1 ? 1 : 5;
    for (let s=1;s<=steps;s++) pc.lineTo(...point(i,m+s/steps,mix(a,b,s/steps)));
  };
  let previous = null;
  for (const {m,v} of y.measured) {
    if (previous && m === previous.m+1) segment(previous.m,previous.v,v);
    else pc.moveTo(...point(i,m,v));
    previous={m,v};
  }
  if (joinNext && previous.m === 11 && years[i+1].values[0] !== null) segment(11,previous.v,years[i+1].values[0]);
  if (highlight) {
    pc.save();pc.strokeStyle=paper;pc.lineWidth=width+2.4;pc.stroke();pc.restore();
  }
  pc.stroke();
  if (highlight) {
    const {v,m} = y.peak;
    const [x,py] = point(i,m,v);
    pc.setLineDash([]);pc.beginPath();pc.arc(x,py,3.3,0,2*Math.PI);pc.fill();
    pc.lineWidth=1.2;pc.strokeStyle=paper;pc.stroke();
  }
}
function drawPlot() {
  pc.clearRect(0,0,layout.w,layout.h);pc.save();
  if(morph<1) radialGrid(1-morph,false);
  if(morph>0) linearGrid(morph,false);
  const inspect = hover ?? keyboard;
  const focus = inspect ?? (playback && !playback.intro || paused ? Math.floor(visible) : null);
  const comparing = focus !== null || pinned !== null;
  pc.lineCap='round';pc.lineJoin='round';
  const end = Math.floor(visible);
  for(let i=0;i<=end;i++) {
    const emphasized = i===last && !comparing;
    trace(i,comparing ? mix(.20,.32,morph) : emphasized ? 1 : mix(.72,.9,morph), emphasized?2:mix(1.1,1.45,morph),false,i<end);
  }
  if (end===last && !comparing) {
    const {v,m} = latest.measured.at(-1);
    pc.globalAlpha=1;pc.fillStyle=latest.color;pc.beginPath();pc.arc(...point(last,m,v),2.7,0,2*Math.PI);pc.fill();
  }
  if (pinned !== null && pinned !== focus) trace(pinned,1,2.5, true,false,true);
  if (focus !== null) trace(focus,1,2.9,false,false,true);
  if(morph<1) radialGrid(1-morph,true);
  if(morph>0) linearGrid(morph,true);
  pc.restore();
}
function drawStripes() {
  const step = stripeW / years.length;
  const scale = stripes.width / stripeW;
  sc.clearRect(0,0,stripeW,stripeH);
  for (const [i,y] of years.entries()) {
    sc.fillStyle=y.color;sc.globalAlpha=i>Math.floor(visible)? .22:1;
    const x = Math.round(i*step*scale)/scale, next = Math.round((i+1)*step*scale)/scale;
    sc.fillRect(x,0,next-x,stripeH);
  }
  sc.globalAlpha=1;
  const mark = (i,isPin) => {
    const x=clamp((i+.5)*step,3,stripeW-3), half=Math.max(3,step*.63);
    const left=clamp(x-half,1,stripeW-2),right=clamp(x+half,2,stripeW-1);
    sc.fillStyle=paper;sc.strokeStyle=paper;sc.lineWidth=2;
    sc.strokeRect(left,1,right-left,stripeH-2);
    sc.strokeStyle=ink;sc.lineWidth=1;sc.strokeRect(left+.5,1.5,right-left-1,stripeH-3);
    if (isPin) {
      sc.beginPath();sc.moveTo(x-4,2);sc.lineTo(x+4,2);sc.lineTo(x,9);sc.closePath();sc.fill();sc.stroke();
    }
  };
  if (pinned !== null) mark(pinned,true);
  if (active() !== pinned) mark(active(),false);
}
let readoutIndex, oldPin;
function stats(y) {return `${y.year}, ${fmt(y.average)} average; warmest: ${months[y.peak.m]}, ${fmt(y.peak.v)}`;}
function update() {
  const i=active();
  if (readoutIndex !== i || oldPin !== pinned) {
    const y=years[i];
    $('year').textContent=y.year;
    $('year').style.color=y.average > .68 ? '#801d30' : y.average < -.13 ? '#214e76' : ink;
    $('mean-label').textContent=y.measured.length < 12 ? 'Available months avg.' : 'Yearly average';
    $('mean').textContent=fmt(y.average);
    $('peak').textContent=`${months[y.peak.m]} ${fmt(y.peak.v)}`;
    stripes.setAttribute('aria-valuenow',y.year);
    stripes.setAttribute('aria-valuetext',stats(y));
    $('comparison').hidden=pinned===null;
    if(pinned!==null) {
      const p=years[pinned];
      $('pinned-stats').textContent=i===pinned ? `Pinned ${p.year}` : `Pinned ${p.year} · ${fmt(p.average)} avg. · ${months[p.peak.m].slice(0,3)} ${fmt(p.peak.v)} peak`;
    }
    readoutIndex=i;oldPin=pinned;
  }
  const playing=Boolean(playback && !playback.intro);
  $('play').classList.toggle('is-playing',playing);
  $('play').querySelector('span').textContent=playing?'Pause':paused?'Resume':'Play';
}
function frame(now) {
  queued=false;
  if(playback) {
    const t=clamp((now-playback.at)/playback.duration,0,1);
    visible=mix(playback.from,last,playback.intro ? 1-Math.pow(1-t,1.8) : t);
    if(t===1) playback=null;
  }
  if(transition) {
    const t=clamp((now-transition.at)/transition.duration,0,1);
    morph=mix(transition.from,target,t*t*(3-2*t));
    if(t===1) transition=null;
  }
  if(layout) {drawPlot();drawStripes();update();}
  if(playback || transition) request();
}
function request(){if(!queued){queued=true;requestAnimationFrame(frame);}}
function togglePlay() {
  if(playback && !playback.intro) {playback=null;paused=true;}
  else {
    const from=paused?visible:0;
    hover=null;keyboard=null;paused=false;visible=from;
    playback={at:performance.now(),from,duration:Math.max(80, (last-from)*105),intro:false};
  }
  request();
}
function setView(next) {
  if(next===target) return;
  target=next;
  $('radial').setAttribute('aria-pressed',next===0);
  $('linear').setAttribute('aria-pressed',next===1);
  $('caption').textContent=next ? 'Monthly temperatures plotted in chronological order.' : 'Each line traces one year, clockwise from January.';
  plot.setAttribute('aria-label',next ? 'Line chart of monthly global temperatures in chronological order' : 'Radial chart of monthly global temperatures, one line per year');
  if(reduced.matches){morph=next;transition=null;}
  else transition={at:performance.now(),from:morph,duration:560};
  request();
}
stripes.setAttribute('aria-valuemin',firstYear);
stripes.setAttribute('aria-valuemax',latest.year);
function explore() {if(playback || paused){playback=null;paused=false;visible=last;}}
function pointerYear(e) {const box=stripes.getBoundingClientRect();return clamp(Math.floor((e.clientX-box.left)/box.width*years.length),0,last);}
stripes.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch' && !stripes.hasPointerCapture(e.pointerId))return;
  explore();hover=pointerYear(e);keyboard=null;request();
});
stripes.addEventListener('pointerleave',()=>{hover=null;request();});
stripes.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  stripes.setPointerCapture(e.pointerId);
  explore();hover=pointerYear(e);keyboard=null;request();
});
function pin(i) {
  pinned=pinned===i?null:i;
  $('announce').textContent=pinned===null?'Comparison cleared.':`Pinned ${stats(years[i])}.`;
  request();
}
stripes.addEventListener('pointerup',e=>{
  if(!stripes.hasPointerCapture(e.pointerId))return;
  const i=pointerYear(e);
  if(e.pointerType==='touch' || e.pointerType==='pen') {
    hover=null;keyboard=i;
    if(pinned===null || pinned===i) pin(i);
    else request();
  } else {
    hover=i;pin(i);
  }
});
stripes.addEventListener('pointercancel',()=>{hover=null;request();});
stripes.addEventListener('keydown',e=>{
  let i=active();
  switch(e.key) {
    case 'ArrowLeft':case 'ArrowDown':i--;break;
    case 'ArrowRight':case 'ArrowUp':i++;break;
    case 'PageDown':i-=10;break;
    case 'PageUp':i+=10;break;
    case 'Home':i=0;break;
    case 'End':i=last;break;
    case 'Enter':e.preventDefault();explore();pin(i);return;
    default:return;
  }
  e.preventDefault();explore();hover=null;keyboard=clamp(i,0,last);request();
});
stripes.addEventListener('blur',()=>{keyboard=null;request();});
function clearPin() {if(pinned!==null)pin(pinned);}
$('clear').addEventListener('click',()=>{stripes.focus({preventScroll:true});clearPin();});
$('play').addEventListener('click',togglePlay);
$('radial').addEventListener('click',()=>setView(0));
$('linear').addEventListener('click',()=>setView(1));
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){clearPin();return;}
  if(e.code==='Space' && !e.target.closest?.('button,input,textarea,select,[contenteditable]')) {
    e.preventDefault();if(!e.repeat)togglePlay();
  }
});
reduced.addEventListener('change',()=>{
  if(!reduced.matches)return;
  if(playback?.intro){visible=last;playback=null;}
  if(transition){morph=target;transition=null;}
  request();
});
new ResizeObserver(resize).observe(plot);
new ResizeObserver(resize).observe(stripes);
window.addEventListener('resize',resize);
resize();
