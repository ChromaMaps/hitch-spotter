import { S } from './sim/state.js';

// ================= SOUND =================
const A={ctx:null};
function initAudio(){ if(A.ctx) return; try{ const ctx=new (window.AudioContext||window.webkitAudioContext)(); A.ctx=ctx;
  A.master=ctx.createGain(); A.master.gain.value=.6; A.master.connect(ctx.destination);
  const o=ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=38; const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=180;
  A.eng=ctx.createGain(); A.eng.gain.value=.05; o.connect(lp).connect(A.eng).connect(A.master); o.start(); A.engO=o;
  const b=ctx.createOscillator(); b.type='square'; b.frequency.value=1050; A.beep=ctx.createGain(); A.beep.gain.value=0; b.connect(A.beep).connect(A.master); b.start();
 }catch(e){ A.ctx=null; } }
function blip(freq,dur,gain,when=0,type='sine',slide=0){ if(!A.ctx) return; const c=A.ctx,t=c.currentTime+when,o=c.createOscillator(),g=c.createGain();
  o.type=type; o.frequency.setValueAtTime(freq,t); if(slide) o.frequency.exponentialRampToValueAtTime(freq*slide,t+dur);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(gain,t+.004); g.gain.exponentialRampToValueAtTime(.0001,t+dur); o.connect(g).connect(A.master); o.start(t); o.stop(t+dur+.02); }
function clunk(){ blip(90,.35,.5,0,'triangle',.5); blip(60,.5,.35,.03,'sine',.6); }
function chime(){ blip(660,.25,.12); blip(880,.3,.1,.08); blip(1320,.4,.08,.16); }
function audioStep(){ if(!A.ctx) return; const v=Math.abs(S.tk.v), t=A.ctx.currentTime;
  A.engO.frequency.setTargetAtTime(38+v*30,t,.2); A.eng.gain.setTargetAtTime(S.state==='parked'?.02:.05+v*.06,t,.2);
  const on = S.tk.v<-.02 && (S.t%1)<.5; A.beep.gain.setTargetAtTime(on?.05:0,t,.01); }

export { A, initAudio, blip, clunk, chime, audioStep };
