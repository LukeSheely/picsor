'use strict';

const $ = (selector) => document.querySelector(selector);
const voices = [ ['Kick','Kick',84], ['Snare','Snare',72], ['Closed hat','C.Hat',59], ['Open hat','O.Hat',54], ['Clap','Clap',66], ['Low tom','Tom',75], ['Rim','Rim',63], ['Cowbell','Bell',53] ];
const presets = [
  { name:'Four on the floor', bpm:122, swing:54, rows:[
    '2000 1000 2000 1000','0000 1000 0000 1000','1011 1010 1011 1010','0010 0010 0010 0020',
    '0000 2000 0000 2000','0000 0000 0001 0010','0001 0000 0100 0001','0000 0010 0010 0000'] },
  { name:'Broken beat', bpm:92, swing:59, rows:[
    '2000 0010 0102 0000','0000 2001 0000 2001','2010 0110 1011 0101','0000 0000 0010 0000',
    '0000 1000 0000 0000','0000 0000 1000 0010','0100 0000 0000 0100','0000 0000 0000 0000'] },
  { name:'Electro', bpm:138, swing:50, rows:[
    '2001 0010 2001 0010','0000 2000 0000 2010','1010 1011 1010 1001','0000 0010 0000 0020',
    '0000 0100 0000 0100','0000 0000 0000 0110','0010 0100 0010 0100','0100 1000 0101 1000'] },
  { name:'Tom & rim', bpm:105, swing:56, rows:[
    '2000 0001 0020 0000','0000 0000 0000 0010','0101 0101 0101 0101','0000 0010 0000 0001',
    '0000 0000 0000 2000','0010 2010 0101 0020','1001 0010 1001 0010','0010 0001 0010 0010'] }
];

let bpm = 122, swing = 54, selected = 0;
let pattern = [], muted = voices.map(() => false), levels = voices.map(v => v[2]);
const pads = [], stepLabels = [], liveButtons = [], presetButtons = [];
const channels=[], sequencedChannels=[];
let tabbablePad;
const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  if (tag === 'button') el.type = 'button';
  return el;
};

function knob({label, min, max, value, change, format}) {
  const dial = make('div','knob');
  dial.tabIndex = 0;
  dial.setAttribute('role','slider');
  dial.setAttribute('aria-label',label);
  dial.setAttribute('aria-valuemin',min);
  dial.setAttribute('aria-valuemax',max);
  dial.append(make('span','needle'));
  let current, drag;
  const set = (next) => {
    current = Math.min(max,Math.max(min,Math.round(next)));
    dial.style.setProperty('--angle',`${-135+(current-min)/(max-min)*270}deg`);
    dial.setAttribute('aria-valuenow',current);
    dial.setAttribute('aria-valuetext',format(current));
    dial.dataset.value = format(current);
    dial.title = `${label}: ${format(current)}`;
    change(current);
  };
  dial.addEventListener('pointerdown',e => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    dial.focus({preventScroll:true});
    dial.setPointerCapture(e.pointerId);
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, value:current };
    dial.classList.add('dragging');
  });
  dial.addEventListener('pointermove',e => {
    if (drag?.id === e.pointerId) set(drag.value + ((drag.y-e.clientY)+(e.clientX-drag.x)*.45)*(max-min)/135);
  });
  const end = e => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    dial.classList.remove('dragging');
  };
  dial.addEventListener('lostpointercapture',end);
  dial.addEventListener('pointercancel',end);
  dial.addEventListener('pointerup',end);
  dial.addEventListener('keydown',e => {
    const keys = {ArrowUp:current+1, ArrowRight:current+1, ArrowDown:current-1, ArrowLeft:current-1, PageUp:current+10, PageDown:current-10, Home:min, End:max};
    if (Object.hasOwn(keys,e.key)) { e.preventDefault(); set(keys[e.key]); }
  });
  set(value);
  return {dial,set};
}

function transportDial(target,label,min,max,value,unit,change) {
  const ring = make('div','dial-ring');
  const output = make('output');
  const control = knob({label,min,max,value,format:v=>`${v}${unit}`,change:v=>{ output.textContent = `${v}${unit}`; change(v); }});
  ring.append(control.dial);
  $(target).append(ring,output,make('span','caption',label));
  return control;
}
const tempoDial = transportDial('#tempo-control','Tempo',45,200,bpm,' BPM',v=>bpm=v);
const swingDial = transportDial('#swing-control','Swing',50,75,swing,'%',v=>swing=v);

for (let g=0;g<4;g++) {
  const group = make('div','beat');
  for (let s=0;s<4;s++) { const label = make('span','',g*4+s+1); stepLabels.push(label); group.append(label); }
  $('#step-head').append(group);
}
voices.forEach(([name,short],i) => {
  const row = make('div','track track-layout');
  const channel = make('div','channel');
  const live = make('button','voice');
  live.setAttribute('aria-label',`Play ${name} (${i+1})`);
  live.setAttribute('aria-keyshortcuts',String(i+1));
  live.append(make('span','key',i+1),make('span','full',name),make('span','short',short));
  live.addEventListener('click',()=>triggerLive(i));
  liveButtons.push(live);
  const volume = knob({label:`${name} level`,min:0,max:100,value:levels[i],format:v=>`${v}%`,change:v=>setLevel(i,v)});
  const mute = make('button','mute hardware','M');
  mute.setAttribute('aria-label',`Mute ${name}`);
  mute.setAttribute('aria-pressed','false');
  mute.addEventListener('click',()=>{
    muted[i]=!muted[i];
    mute.setAttribute('aria-pressed',muted[i]);
    row.classList.toggle('muted',muted[i]);
    setLevel(i,levels[i]);
  });
  channel.append(live,volume.dial,mute);
  const steps = make('div','steps');
  pads[i] = [];
  for (let g=0;g<4;g++) {
    const group = make('div','beat');
    for (let s=0;s<4;s++) {
      const index=g*4+s, pad=make('button','step');
      pad.tabIndex=tabbablePad?-1:0;
      tabbablePad??=pad;
      pad.addEventListener('focus',()=>{
        tabbablePad.tabIndex=-1;
        pad.tabIndex=0;
        tabbablePad=pad;
      });
      pad.addEventListener('click',()=>{
        pattern[i][index]=(pattern[i][index]+1)%3;
        renderPad(i,index);
        if (selected!==null) { selected=null; renderMemory('Edited pattern'); }
      });
      pad.addEventListener('keydown',e=>{
        const next = {ArrowLeft:[i,(index+15)%16],ArrowRight:[i,(index+1)%16],ArrowUp:[(i+7)%8,index],ArrowDown:[(i+1)%8,index]}[e.key];
        if (next) { e.preventDefault(); pads[next[0]][next[1]].focus(); }
      });
      pads[i].push(pad);
      group.append(pad);
    }
    steps.append(group);
  }
  row.append(channel,steps);
  $('#tracks').append(row);
});

presets.forEach((preset,i)=>{
  const button=make('button','preset hardware',`0${i+1}`);
  button.title=preset.name;
  button.setAttribute('aria-label',`Pattern ${i+1}: ${preset.name}`);
  button.addEventListener('click',()=>loadPreset(i));
  presetButtons.push(button);
  $('.pattern-list').append(button);
});
function renderMemory(name) {
  presetButtons.forEach((button,i)=>button.setAttribute('aria-pressed',i===selected));
  $('#pattern-name').textContent=name;
}
function renderPad(i,s) {
  const state=pattern[i][s], pad=pads[i][s];
  pad.dataset.state=state;
  pad.setAttribute('aria-pressed',state===2?'mixed':String(state===1));
  pad.setAttribute('aria-label',`${voices[i][0]}, step ${s+1}: ${['off','hit','accent'][state]}`);
}
function renderPattern(){ pads.forEach((row,i)=>row.forEach((_,s)=>renderPad(i,s))); }
function loadPreset(i) {
  const preset=presets[i];
  selected=i;
  pattern=preset.rows.map(row=>Array.from(row.replaceAll(' ',''),Number));
  tempoDial.set(preset.bpm);
  swingDial.set(preset.swing);
  renderPattern();
  renderMemory(preset.name);
}
$('#clear').addEventListener('click',()=>{
  pattern=voices.map(()=>Array(16).fill(0));
  selected=null;
  renderPattern();
  renderMemory('Empty pattern');
});
loadPreset(0);

// Shared output, with per-voice gain and a separate bus for scheduled notes.
let audio, analyser, noise, wave, sequenceBus;
let running=false, requested=false, scheduler=0, nextTime=0, nextStep=0;
let queued=[], current=-1, liveUntil=0, frame=0;
const firedTimers=[];
function setLevel(i,value) {
  levels[i]=value;
  const gain=muted[i]?0:(value/100)**1.5;
  for (const channel of [channels[i],sequencedChannels[i]]) {
    if (channel) channel.gain.setTargetAtTime(gain,audio.currentTime,.008);
  }
}
function createAudio() {
  audio = new AudioContext({latencyHint:'interactive'});
  const mix=audio.createGain(), compressor=audio.createDynamicsCompressor();
  mix.gain.value=.76;
  compressor.threshold.value=-16;
  compressor.knee.value=17;
  compressor.ratio.value=3.5;
  compressor.attack.value=.003;
  compressor.release.value=.13;
  analyser=audio.createAnalyser();
  analyser.fftSize=2048;
  wave=new Float32Array(analyser.fftSize);
  mix.connect(compressor).connect(analyser).connect(audio.destination);
  voices.forEach((_,i)=>{
    channels[i]=audio.createGain();
    channels[i].gain.value=muted[i]?0:(levels[i]/100)**1.5;
    channels[i].connect(mix);
  });
  createAudio.mix=mix;
  noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*1.3),audio.sampleRate);
  const samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
}
async function wakeAudio() {
  if (!audio) createAudio();
  if (audio.state!=='running') await audio.resume();
}
function filter(input,type,freq,q=.7) {
  const node=audio.createBiquadFilter();
  node.type=type; node.frequency.value=freq; node.Q.value=q;
  input.connect(node);
  return node;
}
function envelope(input,out,t,points) {
  const amp=audio.createGain();
  amp.gain.value=.0001;
  points.forEach(([offset,level],i)=>{
    if (i===0) amp.gain.setValueAtTime(level,t+offset);
    else amp.gain.exponentialRampToValueAtTime(level,t+offset);
  });
  input.connect(amp).connect(out);
  return amp;
}
function tone(out,t,{type='sine',from,to=from,bend=.04,amp,attack=.002,decay,hi,lo}) {
  const osc=audio.createOscillator();
  osc.type=type;
  osc.frequency.setValueAtTime(from,t);
  if (from!==to) osc.frequency.exponentialRampToValueAtTime(to,t+bend);
  let signal=osc;
  if (hi) signal=filter(signal,'highpass',hi);
  if (lo) signal=filter(signal,'lowpass',lo);
  const end=t+decay+.01;
  const gain=envelope(signal,out,t,[[0,.0001],[attack,amp],[decay,.0001]]);
  osc.onended=()=>gain.disconnect();
  osc.start(t); osc.stop(end);
}
function air(out,t,{amp,decay,attack=.001,hi,lo,band,q,bursts}) {
  const src=audio.createBufferSource();
  src.buffer=noise;
  let signal=src;
  if (band) signal=filter(signal,'bandpass',band,q);
  if (hi) signal=filter(signal,'highpass',hi);
  if (lo) signal=filter(signal,'lowpass',lo);
  const gain=envelope(signal,out,t,bursts||[[0,.0001],[attack,amp],[decay,.0001]]);
  src.onended=()=>gain.disconnect();
  src.start(t,Math.random()*.65); src.stop(t+decay+.01);
}
function metal(out,t,freqs,amp,decay,band,hi,lo,type='square',q=.85,done) {
  const sum=audio.createGain();
  const filtered=filter(filter(filter(sum,'bandpass',band,q),'highpass',hi),'lowpass',lo);
  const gain=envelope(filtered,out,t,[[0,.0001],[.0025,amp],[decay*.57,amp*.09],[decay,.0001]]);
  freqs.forEach((from,i)=>{
    const osc=audio.createOscillator();
    osc.type=type; osc.frequency.value=from;
    osc.connect(sum); osc.start(t); osc.stop(t+decay+.01);
    if (!i) osc.onended=()=>{ gain.disconnect(); done?.(); };
  });
  return gain;
}
const openHats=new Map();
function sound(i,t,accent,output) {
  if (!output) return;
  const v=accent?1.28:.87;
  switch(i) {
    case 0:
      tone(output,t,{from:150,to:47,bend:.065,amp:.98*v,decay:.37});
      tone(output,t,{type:'triangle',from:89,to:49,bend:.041,amp:.24*v,decay:.098,lo:850});
      air(output,t,{amp:.13*v,decay:.024,band:1460,q:.9});
      break;
    case 1:
      air(output,t,{amp:.64*v,decay:.235,hi:880,lo:7900});
      air(output,t,{amp:.32*v,decay:.095,band:1850,q:.75});
      tone(output,t,{type:'triangle',from:205,to:151,bend:.041,amp:.39*v,decay:.115,lo:2600});
      tone(output,t,{from:344,to:226,bend:.032,amp:.14*v,decay:.059});
      break;
    case 2:
    case 3: {
      const isOpen=i===3, stream=output===channels[i]?channels:sequencedChannels;
      const tail=openHats.get(stream);
      if(tail && tail.end>t) {
        tail.gain.cancelAndHoldAtTime(Math.max(t,tail.start));
        tail.gain.setTargetAtTime(.0001,Math.max(t,tail.start),.009);
      }
      const hat=audio.createGain(); hat.connect(output);
      const decay=isOpen?.45:.105;
      if(isOpen) openHats.set(stream,{gain:hat.gain,start:t,end:t+decay});
      metal(hat,t,[215,321,377,454,536,839],.24*v,decay,7900,5700,13500,'square',.85,()=>hat.disconnect());
      const noiseDecay=isOpen?.36:.073;
      air(hat,t,{amp:.46*v,decay:noiseDecay,hi:6320,lo:13500});
      break;
    }
    case 4:
      air(output,t,{hi:690,band:1280,q:.75,lo:4700,decay:.065,bursts:[[0,.0001],[.0015,.5*v],[.010,.04],[.013,.65*v],[.022,.05],[.026,.55*v],[.037,.035],[.039,.45*v],[.065,.0001]]});
      air(output,t+.033,{amp:.51*v,attack:.006,decay:.23,hi:1020,lo:5400});
      break;
    case 5:
      tone(output,t,{from:176,to:76,bend:.11,amp:.67*v,decay:.34});
      tone(output,t,{type:'triangle',from:229,to:119,bend:.10,amp:.17*v,decay:.19,lo:1280});
      air(output,t,{amp:.21*v,decay:.049,band:700,q:.95});
      break;
    case 6:
      tone(output,t,{type:'triangle',from:505,to:435,bend:.021,amp:.31*v,decay:.051,lo:3800});
      tone(output,t,{from:1614,to:1530,bend:.016,amp:.27*v,decay:.037});
      air(output,t,{amp:.36*v,decay:.042,band:2200,q:1.5});
      break;
    case 7:
      metal(output,t,[547,845],.38*v,.245,1510,480,3300,'square',1.1);
      metal(output,t,[547,845],.14*v,.05,2260,820,4500,'square',1.2);
      break;
  }
}

async function triggerLive(i) {
  try {
    await wakeAudio();
    sound(i,audio.currentTime+.006,false,channels[i]);
    if (!muted[i] && levels[i]) liveUntil=performance.now()+580;
    liveButtons[i].classList.add('fired');
    clearTimeout(firedTimers[i]);
    firedTimers[i]=setTimeout(()=>liveButtons[i].classList.remove('fired'),125);
    requestDraw();
  } catch { $('#scope-state').textContent='AUDIO UNAVAILABLE'; }
}
function tick() {
  const now=audio.currentTime;
  if (nextTime < now-.15) nextTime=now+.012;
  while(nextTime < now+.095) {
    const time=Math.max(nextTime,now+.003);
    const s=nextStep;
    pattern.forEach((row,i)=>{ if (row[s]) sound(i,time,row[s]===2,sequencedChannels[i]); });
    queued.push({time,step:s});
    nextTime += 60/bpm/2 * (s%2===0?swing/100:1-swing/100);
    nextStep=(s+1)%16;
  }
}
function showStep(step) {
  if(step===current) return;
  const style=(s,on)=>{
    if(s<0) return;
    stepLabels[s].classList.toggle('current',on);
    pads.forEach(row=>row[s].classList.toggle('current',on));
  };
  style(current,false); style(step,true); current=step;
}
function transportState(on) {
  $('#play').setAttribute('aria-pressed',on);
  $('#play-label').textContent=on?'Stop':'Play';
}
async function toggleTransport() {
  if (requested || running) {
    requested=false;
    if (!running) return;
    running=false;
    clearInterval(scheduler);
    const bus=sequenceBus;
    const now=audio.currentTime;
    bus.gain.setValueAtTime(1,now);
    bus.gain.linearRampToValueAtTime(0,now+.02);
    setTimeout(()=>bus.disconnect(),40);
    sequencedChannels.length=0;
    openHats.delete(sequencedChannels);
    queued=[]; showStep(-1);
    transportState(false); requestDraw();
    return;
  }
  requested=true;
  try { await wakeAudio(); } catch { requested=false; $('#scope-state').textContent='AUDIO UNAVAILABLE'; return; }
  if (!requested || running) return;
  requested=false;
  sequenceBus=audio.createGain();
  sequenceBus.connect(createAudio.mix);
  voices.forEach((_,i)=>{
    const channel=audio.createGain();
    channel.gain.value=muted[i]?0:(levels[i]/100)**1.5;
    channel.connect(sequenceBus);
    sequencedChannels[i]=channel;
  });
  running=true; nextStep=0; nextTime=audio.currentTime+.045;
  transportState(true); tick(); scheduler=setInterval(tick,23); requestDraw();
}
$('#play').addEventListener('click',toggleTransport);
window.addEventListener('keydown',e=>{
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code==='Space' && !e.target.closest('input,textarea,select,[contenteditable=true]')) {
    e.preventDefault(); toggleTransport();
  } else if (/^[1-8]$/.test(e.key) && !e.target.closest('input,textarea,select,[contenteditable=true]')) {
    e.preventDefault(); triggerLive(Number(e.key)-1);
  }
});

const canvas=$('#scope'), ctx=canvas.getContext('2d'), status=$('#scope-state');
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
let width=0,height=0, scale=1, lastScope=-Infinity;
function resizeScope() {
  scale=window.devicePixelRatio||1;
  width=canvas.clientWidth; height=canvas.clientHeight;
  canvas.width=Math.round(width*scale); canvas.height=Math.round(height*scale);
  ctx.setTransform(scale,0,0,scale,0,0);
  lastScope=-Infinity;
  requestDraw();
}
function requestDraw(){ if(!frame) frame=requestAnimationFrame(draw); }
function draw(stamp) {
  frame=0;
  if (running) {
    while(queued.length && queued[0].time<=audio.currentTime) showStep(queued.shift().step);
  }
  const active=running||stamp<liveUntil;
  const text=active?'SIGNAL':'STANDBY';
  if(status.textContent!==text) status.textContent=text;
  if (!active || stamp-lastScope>(reduceMotion.matches?65:13)) {
    lastScope=stamp;
    const mid=Math.round(height*.44)+.5;
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle='#14241e'; ctx.fillRect(0,0,width,height);
    ctx.beginPath();
    for(let i=0;i<=16;i++) { const x=Math.round(10+(width-20)*i/16)+.5; ctx.moveTo(x,7); ctx.lineTo(x,height-23); }
    for(let i=0;i<=4;i++) { const y=Math.round(7+(height-30)*i/4)+.5; ctx.moveTo(10,y); ctx.lineTo(width-10,y); }
    ctx.lineWidth=1; ctx.strokeStyle='#2b4438'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(Math.floor(width/2)+.5,7);ctx.lineTo(Math.floor(width/2)+.5,height-23);
    ctx.strokeStyle='#486457';ctx.stroke();
    ctx.beginPath();
    if(active&&analyser) {
      analyser.getFloatTimeDomainData(wave);
      let start=0;
      for(let i=35;i<720;i++) { if(wave[i-1]<=0&&wave[i]>0) { start=i; break; } }
      for(let i=0;i<=512;i++) {
        const x=10+(width-20)*i/512, y=mid-Math.tanh(wave[start+i*2]*2.15)*mid*.73;
        if(i) ctx.lineTo(x,y); else ctx.moveTo(x,y);
      }
    } else { ctx.moveTo(10,mid); ctx.lineTo(width-10,mid); }
    ctx.strokeStyle='#98e8b9'; ctx.lineWidth=1.3; ctx.shadowColor='#67f5a4';ctx.shadowBlur=7;ctx.stroke();ctx.shadowBlur=0;
  }
  if(active) requestDraw();
}
new ResizeObserver(resizeScope).observe(canvas);
window.addEventListener('resize',resizeScope);
resizeScope();
