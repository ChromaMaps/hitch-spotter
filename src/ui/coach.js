import { initAudio } from '../audio.js';
import { setHookPanel } from '../render/views.js';
import { HK, STEPS } from '../sim/constants.js';
import { hookGeom, hookOn, stepDone } from '../sim/hookup.js';
import { G, S } from '../sim/state.js';
import { $ } from './dom.js';

$('hookGuide').addEventListener('click',()=>{ G.guideEnabled=!G.guideEnabled; });
function lessonCue(h,g,next){
  const cue=(title,key,why,id)=>({title,key,why,id});
  const side=s=>s==='D'?'driver':'passenger';
  const num=s=>s==='D'?'1':'2';
  const btn=s=>s==='D'?'hkChainD':'hkChainP';
  if(!next) return cue('Hookup checks complete','Press Enter to finish','Review your results, then try another hookup with the guide off.','hkDone');
  switch(next.k){
    case 'seated': return cue('Lower the coupler onto the ball','Hold J','Watch the gap close. Keep holding when the coupler first touches the ball.','hkDown');
    case 'weight': return cue('Transfer the tongue weight','Keep holding J','Contact is not enough. Keep cranking until the truck supports the tongue.','hkDown');
    case 'latched': return cue('Close the coupler latch','Release J, then press L','The latch closes around the ball.','hkLatch');
    case 'pinned': return cue('Secure the latch','Press P','The pin keeps the latch from opening.','hkPin');
    case 'liftTest': return cue('Test the latch','Hold K, then hold J','Jack up a little: the truck should lift with the trailer. Then lower it again.',null);
    case 'stowed': return g.foot<HK.STOWLIFT
      ?cue('Raise the jack foot','Hold J','Retract the foot until there is enough clearance to stow the jack.','hkDown')
      :cue('Stow the jack','Release J, then press T','The foot is clear. Retract the jack straight up inside the tube for travel clearance.','hkStow');
    case 'chains': {
      if(h.sel){ const other=h.sel==='D'?'P':'D';
        return cue('Cross the '+side(h.sel)+'-side chain','Press '+num(other),'You are holding the '+side(h.sel)+'-side chain. Attach it to the opposite loop. Press Esc to put the chain down without attaching it.',btn(other)); }
      const straight=h.chainD==='D'?'D':h.chainP==='P'?'P':null;
      if(straight) return cue('Correct the straight chain','Press '+num(straight)+' to unhook','The chain goes to the opposite loop, not the loop on the same side.',btn(straight));
      const pick=h.chainD==='P'?'P':'D';
      return cue('Pick up the '+side(pick)+'-side chain','Press '+num(pick),'Then attach it to the opposite loop so the chains cross beneath the tongue.',btn(pick)); }
    case 'inspected': return cue('Check the receiver pin and clip','Press I','This is the pin at the truck receiver, not the coupler latch pin.','hkInspect');
    case 'cord': return cue('Connect the light cord','Press C','Connect the trailer lights before asking the driver to test them.','hkCord');
    case 'lights': return h.lightTimer!==null
      ?cue('Light check in progress','Wait for the check to finish','Watch the brake lights and both turn signals.',null)
      :cue('Test the trailer lights','Press B','Ask the driver to run the brakes and both turn signals.','hkLights');
  }
  return null;
}

const coachButton=$('coachAction');
function stopCoach(){ if(G.coachHeld){G.coachHeld=false; if(S.hook.crank>0) S.hook.crank=0;} }
coachButton.addEventListener('pointerdown',e=>{if(G.highlightedHook==='hkDown'&&e.button===0){e.preventDefault(); initAudio(); G.coachHeld=true; S.hook.crank=1; coachButton.setPointerCapture(e.pointerId);}});
for(const type of ['pointerup','pointercancel','lostpointercapture']) coachButton.addEventListener(type,stopCoach);
window.addEventListener('blur',stopCoach);

coachButton.addEventListener('pointerdown',()=>{G.coachPointerCrank=G.highlightedHook==='hkDown';});
coachButton.addEventListener('click',e=>{if(e.detail&&G.coachPointerCrank){G.coachPointerCrank=false;return;} if(G.highlightedHook&&G.highlightedHook!=='hkDown') $(G.highlightedHook).click();});

function updateHookGuide(h,g,next){
  const toggle=$('hookGuide'), cue=$('learnCue');
  toggle.hidden=!G.keyboardLesson||S.state!=='hookup';
  const pressed=String(G.guideEnabled);
  if(toggle.getAttribute('aria-pressed')!==pressed){toggle.setAttribute('aria-pressed',pressed);toggle.textContent=G.guideEnabled?'Guide: On':'Guide: Off';}
  const tip=!toggle.hidden&&G.guideEnabled?lessonCue(h,g,next):null;
  cue.hidden=!tip;
  if(tip){
    $('stMsg').textContent=tip.title; $('stSub').textContent=tip.why;
    if(cue.textContent!==tip.key) cue.textContent=tip.key;
  }
  const target=tip?.id||null;
  const menuGuide=$('menuGuide'); menuGuide.hidden=!G.keyboardLesson;
  if(menuGuide.getAttribute('aria-pressed')!==pressed){menuGuide.setAttribute('aria-pressed',pressed);menuGuide.textContent=G.guideEnabled?'Guide: On':'Guide: Off';}
  document.body.classList.toggle('hook-quiet',G.keyboardLesson&&!G.guideEnabled);
  coachButton.hidden=!target;
  const label=target?(G.guideDetails?(target==='hkDown'?'Hold to crank':$(target).textContent.trim()):tip.key):'';
  if(coachButton.textContent!==label) coachButton.textContent=label;
  if(target!=='hkDown') stopCoach();
  if(target!==G.highlightedHook){
    if(G.highlightedHook) $(G.highlightedHook).classList.remove('learnNext');
    if(target) $(target).classList.add('learnNext');
    G.highlightedHook=target;
  }
}
// side panel checklist and bar state
function hookHud(){
  const h=S.hook, on=hookOn(); document.body.classList.toggle('hookup',on); if(!on){ stopCoach(); if(G.hookPanel) setHookPanel(null); if(!$('learnCue').hidden) updateHookGuide(h,null,null); return; }
  const g=hookGeom(h), next=STEPS.find(s=>!stepDone(s.k)&&s.req);
  $('hookList').innerHTML=STEPS.map((s,i)=>{ const ok=stepDone(s.k); return `<li class="${ok?'ok':s===next?'next':''}${s.req?'':' opt'}"><span>${ok?'✓':i+1}</span>${s.t}${s.req?'':' <em>optional</em>'}</li>`; }).join('');
  $('hookList').style.display=S.easy?'':'none'; $('hookHidden').style.display=S.easy?'none':'';
  const nDone=STEPS.filter(s=>s.req&&stepDone(s.k)).length, nReq=STEPS.filter(s=>s.req).length;
  $('hookCount').textContent=`${nDone} of ${nReq} required steps done`;
  const summary=`Checklist (${nDone}/${nReq})`; if($('checkMenu').textContent!==summary) $('checkMenu').textContent=summary;
  const title='Hitch Spotter'; if($('hookTitle').textContent!==title) $('hookTitle').textContent=title;
  $('hookErr').innerHTML=h.log.filter(l=>l.kind==='err').slice(-4).map(l=>`<li>${l.msg}</li>`).join('')||'<li class="none">No mistakes yet.</li>';
  $('hkJack').textContent=h.stowed?'stowed':g.foot>0.005?`foot ${Math.round(g.foot*100)} cm up`:g.seated?'on ball, foot down':`coupler ${Math.round((HK.SEAT-h.L)*100)} cm above ball`;
  $('hkLoad').textContent=g.weight?'truck':g.seated?'shared':'jack';
  const sel=h.sel; for(const [id,s] of [['hkChainD','D'],['hkChainP','P']]){ const b=$(id), hooked=s==='D'?h.chainD:h.chainP;
    b.textContent=sel?`→ ${s==='D'?'Driver':'Passenger'} loop`:hooked?`${s==='D'?'Driver':'Pass.'} chain ✓`:`${s==='D'?'Driver':'Passenger'} chain`; b.classList.toggle('on',!sel&&!!hooked); b.classList.toggle('sel',!!sel); }
  for(const [id,v] of [['hkLatch',h.latched],['hkPin',h.pinned],['hkStow',h.stowed],['hkCord',h.cord],['hkInspect',h.inspected],['hkLights',h.lights]]) $(id).classList.toggle('on',!!v);
  $('hkDown').classList.toggle('held',h.crank>0); $('hkUp').classList.toggle('held',h.crank<0);
  if(S.state==='hookup'){ $('stLab').textContent='Phase 4 · Hook up the trailer';
    $('stMsg').textContent=S.easy?(next?next.t+'.':'All steps done. Do your walk-around: press Done.'):'Hook up the trailer, in the right order.';
    $('stSub').textContent=h.sel?'Now click a loop on the truck (or press 1 = driver side, 2 = passenger side).':
      (S.easy&&next?{seated:'Hold the jack crank: hold J, or press and hold the J hotspot.',weight:'Keep holding the crank until the truck squats and takes the load.',latched:'Click the latch (L).',pinned:'Click the pin (P).',liftTest:'Hold K to jack up a little, then hold J to lower it again.',stowed:'Keep cranking until the foot is well off the ground, then stow the jack (T).',chains:'Pick up a chain and hook it to the loop on the OPPOSITE side (1, 2).',inspected:'Check the receiver pin (I).',cord:'Plug in the cord (C).',lights:'Ask the driver for a light check (B).'}[next.k]:'Click the parts, or use the buttons and keys shown on them.'); }
  else { $('stLab').textContent='Phase 4 · Done'; $('stMsg').textContent='Hookup finished.'; $('stSub').textContent='See the result card. Redo hookup or start a new setup.'; }
  updateHookGuide(h,g,next);
}

export { lessonCue, coachButton, stopCoach, updateHookGuide, hookHud };
