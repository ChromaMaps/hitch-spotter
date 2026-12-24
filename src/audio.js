import { S } from './sim/state.js';

// ================= SOUND =================
const A={ctx:null};
function initAudio(){ if(A.ctx) return; try{ const ctx=new (window.AudioContext||window.webkitAudioContext)(); A.ctx=ctx;
  A.master=ctx.createGain(); A.master.gain.value=muted?0:.6; A.master.connect(ctx.destination);
  const o=ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=38; const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=180;
  A.eng=ctx.createGain(); A.eng.gain.value=.05; o.connect(lp).connect(A.eng).connect(A.master); o.start(); A.engO=o;
  const b=ctx.createOscillator(); b.type='square'; b.frequency.value=1050; A.beep=ctx.createGain(); A.beep.gain.value=0; b.connect(A.beep).connect(A.master); b.start();
  A.noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate); const nd=A.noise.getChannelData(0); for(let i=0;i<nd.length;i++) nd[i]=Math.random()*2-1;
  const bed=(type,f,q)=>{ const n=ctx.createBufferSource(),fl=ctx.createBiquadFilter(),g=ctx.createGain(); n.buffer=A.noise; n.loop=true; fl.type=type; fl.frequency.value=f; fl.Q.value=q; g.gain.value=0; n.connect(fl).connect(g).connect(A.master); n.start(); return g; };
  A.roll=bed('bandpass',520,.6); A.night=bed('lowpass',420,.3);
 }catch{ A.ctx=null; } }
function blip(freq,dur,gain,when=0,type='sine',slide=0){ if(!A.ctx) return; const c=A.ctx,t=c.currentTime+when,o=c.createOscillator(),g=c.createGain();
  o.type=type; o.frequency.setValueAtTime(freq,t); if(slide) o.frequency.exponentialRampToValueAtTime(freq*slide,t+dur);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(gain,t+.004); g.gain.exponentialRampToValueAtTime(.0001,t+dur); o.connect(g).connect(A.master); o.start(t); o.stop(t+dur+.02); }
function clunk(){ blip(90,.35,.5,0,'triangle',.5); blip(60,.5,.35,.03,'sine',.6); }
function chime(){ blip(660,.25,.12); blip(880,.3,.1,.08); blip(1320,.4,.08,.16); }
// short burst of filtered noise: metal, gravel, rubber
function burst(freq,q,dur,gain,when=0,slide=1){ if(!A.ctx) return; const c=A.ctx,t=c.currentTime+when,n=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
  n.buffer=A.noise; n.loop=true; f.type='bandpass'; f.Q.value=q; f.frequency.setValueAtTime(freq,t); f.frequency.exponentialRampToValueAtTime(Math.max(30,freq*slide),t+dur);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(gain,t+.004); g.gain.exponentialRampToValueAtTime(.0001,t+dur); n.connect(f).connect(g).connect(A.master); n.start(t,Math.random()); n.stop(t+dur+.02); }
const jit=(v,k=.12)=>v*(1+(Math.random()-.5)*k);
// one sound for each thing a hand does; the sim and the tire animation say which
const FX={
  clunk,
  latch(){ burst(2600,5,.05,.5); burst(1300,7,.09,.5,.045,.7); blip(170,.1,.25,.04,'triangle',.6); },
  pin(){ burst(4200,9,.05,.3); blip(1900,.07,.06,.03,'triangle',.8); },
  chain(){ for(let i=0;i<9;i++) burst(jit(3600,.5),10,.045,.26*(1-i/12),i*.045+Math.random()*.02); },
  plug(){ burst(900,3,.06,.4); burst(1700,6,.04,.3,.07); },
  creak(){ burst(jit(420),14,.16,.5,0,.7); burst(2100,8,.05,.35,.17); },
  nut(){ for(let i=0;i<4;i++) burst(jit(3900),12,.025,.2,i*.055); burst(5200,14,.05,.16,.24); },
  tight(){ for(let i=0;i<3;i++) burst(jit(1500),9,.03,.3,i*.07); burst(520,12,.12,.45,.22,.8); },
  jack(lift){ burst(jit(900-300*(lift||0)),7,.045,.32); blip(jit(150),.05,.07,0,'triangle',.7); },
  crank(){ burst(jit(1500),9,.03,.2); burst(700,7,.03,.14,.03); },
  thud(){ blip(74,.28,.5,0,'sine',.55); burst(260,1.2,.18,.5,0,.5); burst(1500,1,.12,.14,.02); },
};
function sound(kind,...a){ if(kind==='blip') blip(...a); else if(FX[kind]) FX[kind](...a); }
let muted=(()=>{ try{ return localStorage.getItem('hitchMute')==='1'; }catch(e){ return false; } })();
function setMuted(v){ muted=!!v; try{ localStorage.setItem('hitchMute',muted?'1':'0'); }catch(e){} if(A.ctx) A.master.gain.setTargetAtTime(muted?0:.6,A.ctx.currentTime,.03); }
const isMuted=()=>muted;
// hookup parts make their sound when their state changes, whichever button, key or label was used
let was={};
function hookSounds(){ const h=S.hook; if(!h) return; const n={latched:h.latched,pinned:h.pinned,stowed:h.stowed,chainD:h.chainD,chainP:h.chainP,cord:h.cord,turn:Math.floor(h.crankPh/1.05)};
  if(was.h===h){ if(n.latched!==was.latched) FX.latch(); if(n.pinned!==was.pinned) FX.pin(); if(n.chainD!==was.chainD||n.chainP!==was.chainP) FX.chain(); if(n.cord!==was.cord) FX.plug(); if(n.turn!==was.turn) FX.crank(); }
  was={h,...n}; }
/** The engine runs only when someone is in the cab: off for the start screen and the tire change. */
function audioStep(live=true){ if(!A.ctx) return; hookSounds(); const v=Math.abs(S.tk.v), t=A.ctx.currentTime, run=live&&S.state!=='tire', idle=run&&['parked','hookup','hooked'].includes(S.state);
  A.engO.frequency.setTargetAtTime(38+v*30,t,.2); A.eng.gain.setTargetAtTime(!run?0:idle?.02:.05+v*.06,t,.2);
  A.roll.gain.setTargetAtTime(run?Math.min(.22,v*.2):0,t,.12);                                              // tires on gravel
  A.night.gain.setTargetAtTime(live?.012:.02,t,.8);
  const on=run&&S.tk.v<-.02&&(S.t%1)<.5; A.beep.gain.setTargetAtTime(on?.05:0,t,.01); }

export { A, initAudio, blip, clunk, chime, sound, setMuted, isMuted, audioStep };
