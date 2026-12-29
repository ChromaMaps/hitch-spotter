import { initAudio } from '../audio.js';
import { HAND, startCamera, stopCamera } from '../input/hands.js';
import { V3 } from '../render/legacy3d.js';
import { R } from '../render/bridge.js';
import { HEAD, headStart, headStop, headRecentre } from '../input/head.js';
import { clean } from '../render/top2d.js';
import { setView } from '../render/views.js';
import { TK } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { hookOn } from '../sim/hookup.js';
import { initTow, towMetrics } from '../sim/tow.js';
import { TIRE_STEPS, initTire, tireAct, tireNextStep } from '../sim/tire.js';
import { G, S } from '../sim/state.js';
import { $, toast } from './dom.js';
import { startHookup } from './hookup.js';
import { newSetup, restart, setEasy, unpark } from './session.js';

$('guideBtn').addEventListener('click',()=>S.guide=!S.guide);
$('easyBtn').addEventListener('click',()=>setEasy(!S.easy));
document.querySelectorAll('#start input[name=mode]').forEach(r=>r.addEventListener('change',()=>{ if(r.checked) setEasy(r.value==='easy',true); }));
$('sameBtn').addEventListener('click',restart); $('newBtn').addEventListener('click',newSetup);
$('resCont').addEventListener('click',unpark); $('resSame').addEventListener('click',restart); $('resNew').addEventListener('click',newSetup);
$('cleanBtn').addEventListener('click',()=>{ document.body.classList.toggle('clean'); S.cam.init=false; if(clean()) toast('Press H to show controls'); });
$('helpBtn').addEventListener('click',()=>$('helpModal').classList.add('open'));
$('camBtn').addEventListener('click',()=>{ if(HAND.on) stopCamera(); else startCamera().then(ok=>{ if(ok) toast('Hand up, palm toward you, hold still until the ring is green. Then beckon. Palm down = slow, palm out = stop.',3800); }); });
$('camMinBtn').addEventListener('click',()=>{ const m=document.body.classList.toggle('camMin'); $('camMinBtn').textContent=m?'Show':'Hide'; S.cam.init=false; });
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).classList.remove('open')));
document.querySelectorAll('.modal').forEach(m=>m.addEventListener('click',e=>{ if(e.target===m) m.classList.remove('open'); }));

const driveActive=()=>G.driverMode&&!hookOn();
const swOn=()=>!!R.world;
const backupActive=()=>driveActive()&&V3.on&&(G.drivePerspective==='dash'||G.drivePerspective==='full');
const mirrorActive=()=>driveActive()&&V3.on&&(G.drivePerspective==='left'||G.drivePerspective==='right');
const cabActive=()=>V3.on&&driveActive()&&(G.drivePerspective==='dash'||mirrorActive());
function driveDisplay(){
  const sw=swOn();
  const isTow=S.state==='tow';
  const isTire=S.state==='tire';
  document.body.classList.toggle('sw3on',sw);
  document.body.classList.toggle('tow-mode',isTow);
  document.body.classList.toggle('tire-mode',isTire);
  document.body.classList.toggle('driver-mode',driveActive());
  document.body.classList.toggle('driver-camera',backupActive()&&G.drivePerspective==='full');
  document.body.classList.toggle('driver-cab',cabActive()&&!sw);
  document.body.classList.toggle('mirror-left',mirrorActive()&&G.drivePerspective==='left'&&!sw);
  document.body.classList.toggle('mirror-right',mirrorActive()&&G.drivePerspective==='right'&&!sw);
  if(cabActive()) $('cabInterior').style.setProperty('--wheel-turn',`${S.tk.d*135}deg`);
  const labels={dash:'Hitch Spotter',left:'Hitch Spotter',right:'Hitch Spotter',rear:'Hitch Spotter',full:'Hitch Spotter',outside:'Hitch Spotter'};
  const label=V3.on?labels[G.drivePerspective]:'Hitch Spotter';
  if($('driveLabel').textContent!==label) $('driveLabel').textContent=label;
  for(const [id,mode] of [['cabLeft','left'],['cabDash','dash'],['cabRight','right'],['cabRear','rear']]){
    const btn=$(id), active=String(V3.on&&G.drivePerspective===mode);
    if(btn.getAttribute('aria-pressed')!==active)btn.setAttribute('aria-pressed',active);
    btn.disabled=V3.ok===false;
  }
  $('driveView').disabled=V3.ok===false;
  const db=$('toDriverBtn'); if(db) db.setAttribute('aria-pressed',String(driveActive()));
  // sync #towBar scenario/glance buttons and coaching chip
  if(isTow && S.tow){
    document.querySelectorAll('#towBar button[data-tosc]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tosc===S.tow.scenario)));
    document.querySelectorAll('#towBar button[data-toview]').forEach(b=>b.setAttribute('aria-pressed',String(G.drivePerspective===b.dataset.toview)));
    const cue=$('towCue');
    if(cue){
      const gDeg=Math.round(S.tow.gamma*180/Math.PI);
      const m=towMetrics();
      const angTxt=`Hitch ${Math.abs(gDeg)}° ${Math.abs(gDeg)<2?'straight':gDeg>0?'right':'left'}`;
      const status=S.tow.done?`Parked in the bay with ${S.tow.pullUps} pull-up${S.tow.pullUps===1?'':'s'}.`
        :S.tow.jackknife?'Jackknife. Pull ahead to straighten out.'
        :m.inside?`In the bay. Hold still for ${(Math.max(0,3-S.tow.lockHeld)).toFixed(1)} s.`
        :S.tow.warn?`Sharp angle, ${Math.abs(gDeg)}°. Pull ahead if it keeps growing.`
        :'In reverse the trailer goes the other way: steer left to send it right.';
      $('towAng').textContent=angTxt;
      $('towAng').className=S.tow.jackknife?'bad':S.tow.warn?'warn':'ok';
      $('towMsg').textContent=status;
    }
  }
  // sync Tire change floating tutorial bubble
  const tb=$('tireBubble');
  if(tb){
    if(!isTire||!S.tire){ tb.hidden=true; }
    else {
      tb.hidden=false;
      const next=tireNextStep();
      const doneIdx=next?TIRE_STEPS.findIndex(s=>s.k===next.k):TIRE_STEPS.length;
      $('tbStep').textContent=next?`Step ${doneIdx+1} of ${TIRE_STEPS.length}`:'Complete';
      $('tbErr').textContent=S.tire.errs.length?`${S.tire.errs.length} mistake${S.tire.errs.length===1?'':'s'}`:'No mistakes';
      if(next){
        $('tbTitle').textContent=next.title;
        $('tbWhy').textContent=next.why;
        const btn=$('tbAct');
        btn.hidden=false;
        const lbl=next.k==='torque'?`${next.btn} (${S.tire.torqued.length+1}/6)`:next.btn;
        if(btn.textContent!==lbl) btn.textContent=lbl;
        const star=$('tbStar');
        if(next.k==='torque'){
          star.hidden=false;
          star.innerHTML=[0,1,2,3,4,5].map(i=>`<span class="dot${S.tire.torqued.includes(i)?' on':''}">${i+1}</span>`).join('');
        } else { star.hidden=true; star.innerHTML=''; }
      } else {
        $('tbTitle').textContent='Tire changed safely';
        $('tbWhy').textContent='Remove the wheel chock and stow the flat tire and tools before driving.';
        const star=$('tbStar');
        star.hidden=false;
        star.innerHTML=[0,1,2,3,4,5].map(i=>`<span class="dot on">${i+1}</span>`).join('');
        $('tbAct').hidden=false;
        $('tbAct').textContent='Practice again';
      }
    }
  }
}
function enterDriverView(){
  if(hookOn()||driveActive()) return;
  if(V3.ok===false&&!R.world){ toast('Driver view needs WebGL, which this browser has turned off.',2600); return; }
  for(const k in S.sig) S.sig[k]=false;
  G.driverMode=true; G.drivePerspective='dash';
  setView('chase',true,false); driveDisplay();
 }
function leaveDriverView(view='top'){
  if(!driveActive()) return;
  for(const k in S.sig) S.sig[k]=false;
  G.driverMode=false;
  setView(view,true,false); driveDisplay();
  toast('<b>Spotter view</b>: back to signalling the driver',1800);
}
function chooseDriverView(mode){
  if(!driveActive()||V3.ok===false) return;
  G.drivePerspective=mode; setView('chase',true,false); driveDisplay();
}
function toggleDriverView(){
  if(S.state==='tow') return chooseDriverView(G.drivePerspective==='outside'?'both':'outside');
  chooseDriverView(G.drivePerspective==='full'?'outside':G.drivePerspective==='outside'?'dash':'full');
}
for(const [id,mode] of [['cabLeft','left'],['cabDash','dash'],['cabRight','right'],['cabRear','rear']]) $(id).addEventListener('click',()=>{chooseDriverView(mode);$(id).blur();});
$('toSpotterBtn')?.addEventListener('click',e=>{ leaveDriverView('top'); e.currentTarget.blur(); });
function jumpToHookup(){
  if(hookOn()) return;
  for(const k in S.sig) S.sig[k]=false;
  if(S.state==='parked'&&S.result?.ok) startHookup();
  else practiceAligned();
}
$('toHookupBtn')?.addEventListener('click',e=>{ jumpToHookup(); e.currentTarget.blur(); });
$('barHookupBtn')?.addEventListener('click',e=>{ jumpToHookup(); e.currentTarget.blur(); });
// unified persistent top bar mode switcher across Spotter / Driver / Hookup / Tow
function enterTowMode(scenario='straight',demo=false){
  for(const k in S.sig) S.sig[k]=false;
  document.body.classList.remove('hookup');
  $('result').style.display='none';
  G.started=true;
  G.driverMode=true;
  if(S.state!=='tow'||demo||S.tow?.demo||S.tow?.taken||!['both','left','right','outside','above'].includes(G.drivePerspective)) G.drivePerspective=demo?'above':'both';          // backing a trailer is done in the mirrors
  initTow(scenario,demo);
  setView('chase',true,false);
  driveDisplay();
}
function enterTireMode(){
  for(const k in S.sig) S.sig[k]=false;
  document.body.classList.remove('hookup');
  $('result').style.display='none';
  G.started=true;
  G.driverMode=false;
  initTire();
  setView('chase',true,false);
  driveDisplay();
}
const tbAct=$('tbAct');
if(tbAct){
  let pumpHold=false;                                             // the jack is held, up or down
  const stopPump=()=>{ if(pumpHold){ pumpHold=false; if(S.tire) S.tire.pumping=0; } };
  tbAct.addEventListener('pointerdown',e=>{
    const next=tireNextStep();
    if(next?.hold&&e.button===0){ e.preventDefault(); initAudio(); pumpHold=true; S.tire.pumping=next.k==='jack'?1:-1; tbAct.setPointerCapture?.(e.pointerId); }
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture']) tbAct.addEventListener(ev,stopPump);
  tbAct.addEventListener('click',e=>{
    const next=tireNextStep();
    if(e.detail&&next?.hold) return;
    if(!next){ enterTireMode(); return; }
    if(next.k==='jack') tireAct('jack');
    else tireAct(next.k);
  });
}
$('tireRestart')?.addEventListener('click',e=>{ enterTireMode(); e.currentTarget.blur(); });
$('tireMenu')?.addEventListener('click',e=>{ $('driveExit').click(); e.currentTarget.blur(); });
/** Go to a job from anywhere. Moving between Spot and Drive in mid-run keeps the truck where it is. */
function goMode(m){
  const backing=G.started&&S.state==='run';
  for(const k in S.sig) S.sig[k]=false;
  document.body.classList.remove('hookup'); $('result').style.display='none'; $('start').style.display='none';
  G.started=true; G.keyboardLesson=true; G.guideEnabled=S.easy; initAudio();
  if(m==='tire') enterTireMode();
  else if(m==='tow') enterTowMode(S.tow?.scenario||'straight');
  else if(m==='hookup'){
    if(S.state==='parked'&&S.result?.ok) return startHookup();
    G.practiceOnly=true; G.driverMode=false; S.tr={x:S.setup.trX,y:0,ph:S.setup.trPh}; practiceAligned();
  }
  else {
    G.practiceOnly=false;
    if(!backing){ G.driverMode=false; restart(); }
    if(m==='driver') enterDriverView();
    else { G.driverMode=false; setView((()=>{ try{ return localStorage.getItem('hitchView2')||'chase'; }catch{ return 'chase'; } })(),true,false); driveDisplay(); }
  }
}
document.querySelectorAll('.modeSeg button[data-mode]').forEach(b=>b.addEventListener('click',()=>{ goMode(b.dataset.mode); b.blur(); }));
document.querySelectorAll('#towBar button[data-tosc]').forEach(b=>b.addEventListener('click',()=>{ enterTowMode(b.dataset.tosc); b.blur(); }));
document.querySelectorAll('#towBar button[data-toview]').forEach(b=>b.addEventListener('click',()=>{ chooseDriverView(b.dataset.toview); b.blur(); }));
$('towRestart')?.addEventListener('click',e=>{ enterTowMode(S.tow?.scenario||'straight'); e.currentTarget.blur(); });
$('towMenu')?.addEventListener('click',e=>{ $('driveExit').click(); e.currentTarget.blur(); });
document.querySelectorAll('#spotNav button[data-sview]').forEach(b=>b.addEventListener('click',()=>{ setView(b.dataset.sview); b.blur(); }));
document.querySelectorAll('#spotNav button[data-nav="restart"]').forEach(b=>b.addEventListener('click',()=>{ restart(); b.blur(); }));
document.querySelectorAll('#spotNav button[data-nav="menu"]').forEach(b=>b.addEventListener('click',()=>{ $('driveExit').click(); b.blur(); }));
window.addEventListener('keydown',e=>{
  if(!driveActive()||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea,[contenteditable]')||document.querySelector('.modal.open')) return;
  const mode={q:'left',c:S.state==='tow'?'both':'dash',e:'right',x:R.world?'rear':null}[e.key.toLowerCase()];
  if(mode){e.preventDefault();e.stopImmediatePropagation();chooseDriverView(mode);}
},{capture:true});
$('driveView').addEventListener('click',()=>{toggleDriverView();$('driveView').blur();});
$('driveRestart').addEventListener('click',()=>{restart();$('driveRestart').blur();});
$('driveExit').addEventListener('click',()=>{G.driverMode=false;restart();setView('top',true,false);driveDisplay();G.started=false;$('start').style.display='';});
$('driveStart').addEventListener('click',()=>{
  if(HAND.loading) return;
  G.driverMode=true; G.drivePerspective='dash'; G.practiceOnly=false; G.keyboardLesson=true; G.guideEnabled=true; G.started=true;
  $('start').style.display='none'; initAudio(); restart();
});

$('startKb').addEventListener('click',()=>{ G.keyboardLesson=true; $('start').style.display='none'; G.started=true; initAudio(); toast('Hold <b>Come back</b> (↓) to start the driver reversing',2600); });
$('practice').addEventListener('click',()=>{
  if(HAND.loading) return;
  G.practiceOnly=true; G.keyboardLesson=true; G.guideEnabled=true; G.started=true;
  $('start').style.display='none'; $('newBtn').textContent='Backing setup'; initAudio(); restart();
});
function practiceAligned(){
  const t=S.tr, th=t.ph;
  S.tk={x:t.x+TK.ball*Math.cos(th),y:t.y+TK.ball*Math.sin(th),th,v:0,d:0};
  S.state='parked'; S.result={ok:true,d:offset().d}; startHookup();
}
$('startCam').addEventListener('click',async()=>{ $('startCam').disabled=true; const ok=await startCamera(); $('startCam').disabled=false;
  if(!ok) return; $('start').style.display='none'; G.started=true; toast('Hand up, palm toward you, hold still until the ring is green. Then beckon. Palm down = slow, palm out = stop.',3800); });

// ---- driver's seat: head tracking (T, Z recentres) and the spotter cue chip ----
function uiHead(){ const b=$('headBtn'); b.textContent=HEAD.loading?'Head: starting…':HEAD.on?'Head: On':'Head track'; b.setAttribute('aria-pressed',String(HEAD.on)); }
$('headBtn').addEventListener('click',e=>{ HEAD.on?headStop():headStart(); e.currentTarget.blur(); });
$('aiBtn').addEventListener('click',e=>{ const on=R.world?R.world.toggleAI():true; e.currentTarget.setAttribute('aria-pressed',String(on)); e.currentTarget.blur(); });
window.addEventListener('keydown',e=>{
  if(!driveActive()||e.repeat||e.ctrlKey||e.metaKey||e.target.matches('input,select,textarea')) return;
  const k=e.key.toLowerCase();
  if(k==='t'){ e.preventDefault(); HEAD.on?headStop():headStart(); }
  else if(k==='z'){ e.preventDefault(); headRecentre(); V3.orbit={az:-2.2,el:.42,r:13}; toast('View recentred',1000); }
},{capture:true});

export { goMode, enterTowMode, enterTireMode, uiHead, driveActive, swOn, backupActive, mirrorActive, cabActive, driveDisplay, enterDriverView, leaveDriverView, jumpToHookup, chooseDriverView, toggleDriverView, practiceAligned };
