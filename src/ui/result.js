import { blip, chime } from '../audio.js';
import { PASS, STEPS } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { hookOn, stepDone } from '../sim/hookup.js';
import { G, S } from '../sim/state.js';
import { $, toast } from './dom.js';
import { startHookup } from './hookup.js';

// ================= RESULT =================
const cm = v => `${Math.round(Math.abs(v)*100)} cm`;
function showResult(crash){
  const o=offset(), el=$('result');
  if(crash){ el.style.borderLeftColor='var(--bad)'; $('resH').innerHTML='<span style="color:var(--bad)">Contact</span>'; $('resP').textContent=crash; $('resCont').style.display='none'; $('resHook').style.display='none'; }
  else{
    const ok=o.d<=PASS;
    el.style.borderLeftColor=ok?'var(--ok)':'var(--warn)';
    $('resH').innerHTML= ok?'<span style="color:var(--ok)">Lined up</span>':'<span style="color:var(--warn)">Not lined up</span>';
    const lat= Math.abs(o.lat)<.005?'centred':`${cm(o.lat)} ${o.lat>0?'right':'left'}`;
    const lon= Math.abs(o.lon)<.005?'on target':`${cm(o.lon)} ${o.lon>0?'short':'past'}`;
    $('resP').innerHTML= ok ? `Ball is ${cm(o.d)} from the socket (${lat}, ${lon}). Lowering the jack will seat the coupler on the ball.`
      : `Ball is ${cm(o.d)} from the socket (${lat}, ${lon}). Per the procedure, signal the driver again and repeat until it lines up.`;
    $('resCont').style.display= ok?'none':'';
    $('resHook').style.display= ok?'':'none'; $('resHook').textContent='Start hookup ▶';
    if(ok) chime(); S.result={ok,d:o.d};
  }
  $('resS').textContent=`Time ${S.t.toFixed(1)} s · ${S.stops} stop${S.stops===1?'':'s'} · top reversing speed ${S.maxV.toFixed(2)} m/s.${o.d<=PASS&&!crash?' Next: hook up the trailer (Enter).':''}`;
  if(G.driverMode){
    const past=Math.max(G.overshoot,-o.lon,0);
    G.driveReview=`Final alignment: ${cm(o.d)} off centre. ${past>=.005?'Maximum overshoot near the hitch: '+cm(past)+'.':'No measurable overshoot near the hitch.'}`;
    $('resS').textContent=G.driveReview+' '+$('resS').textContent;
    if(!crash&&!S.result?.ok){$('resCont').textContent='Reposition'; $('resP').textContent='Reposition and try again. Press Enter to resume driving.';}
  } else $('resCont').textContent='Signal again (reposition)';
  el.style.display='block';
}

function finishHookup(){
  const h=S.hook; if(S.state!=='hookup') return;
  if(h.lightTimer!==null) return toast('Light check in progress. Wait for it to finish before pressing Done.',2400);
  if(G.keyboardLesson&&G.guideEnabled&&STEPS.some(s=>s.req&&!stepDone(s.k))) return toast('Not finished yet. Follow the highlighted step, then press Enter.',2600);
  S.state='hooked'; h.done=true; h.crank=0;
  const miss=STEPS.filter(s=>s.req&&!stepDone(s.k)), straight=(h.chainD&&h.chainD==='D')||(h.chainP&&h.chainP==='P');
  const nErr=Object.values(h.errs).reduce((a,b)=>a+b,0), pass=!miss.length;
  const el=$('result');
  $('resH').innerHTML=pass?(nErr?'<span style="color:var(--warn)">Hooked up, with mistakes</span>':'<span style="color:var(--ok)">Hooked up and ready to tow</span>'):'<span style="color:var(--bad)">Not safe to tow</span>';
  $('resP').innerHTML=(miss.length?'<b>Not done:</b><br>'+miss.map(s=>'• '+s.t+(s.k==='chains'&&straight?' (hooked straight, not crossed)':'')).join('<br>'):'Every required step is done.')+
    (nErr?'<br><br><b>Mistakes ('+nErr+'):</b><br>'+h.log.filter(l=>l.kind==='err').map(l=>'• '+l.msg).join('<br>'):'')+
    (h.liftTest?'':'<br><br><span style="color:var(--mute)">Tip: a lift test (crank the jack up a touch after pinning) confirms the coupler is locked on.</span>');
  $('resS').textContent=`Hookup time ${(S.t-h.t0).toFixed(0)} s · ${G.practiceOnly?'backing skipped':`backing ${h.t0.toFixed(1)} s`}.`;
  if(G.driverMode&&G.driveReview) $('resS').textContent+=' '+G.driveReview;
  $('resCont').style.display='none'; $('resHook').style.display=''; $('resHook').textContent='Redo hookup'; el.style.display='block';
  pass?chime():blip(220,.3,.15,0,'sawtooth',.6);
}
function redoHookup(){ if(!hookOn()) return; S.state='parked'; S.result={ok:true}; startHookup(); }

export { cm, showResult, finishHookup, redoHookup };
