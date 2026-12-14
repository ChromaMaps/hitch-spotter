import { HAND } from '../input/hands.js';
import { D2R, DRV, PASS, SIGS } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { hookOn } from '../sim/hookup.js';
import { G, S } from '../sim/state.js';
import { $ } from './dom.js';
import { cm } from './result.js';

// ================= HUD =================
function hud(){
  const o=offset(), tk=S.tk, c=S.cmd;
  let msg, sub;
  if(S.state==='crash'){ msg='Stop! Contact with the trailer.'; sub='Restart or try a new setup.'; }
  else if(S.state==='parked'){ msg=S.result?.ok?'Truck in park. Ball lined up.':'Truck in park. Not lined up.'; sub=S.result?.ok?'Press Enter to start the hookup.':'Signal again to reposition.'; }
  else if(G.keyboardLesson&&G.guideEnabled&&S.state==='run'&&o.d<=PASS){ msg='Ball lined up'; sub='Hold Space until the truck shifts into Park, then press Enter.'; }
  else if(o.d>2.5&&S.easy){ msg='Bring the truck straight back.'; sub=HAND.on?'Easy mode: the truck is lined up. Beckon to bring it back. No keyboard needed.':'Easy mode: the truck is lined up. Hold Come back (↓).'; }
  else if(o.d>2.5){ msg='Bring the truck back.'; sub=HAND.on?'Beckon to bring the truck back. Steer with ← → early, while there is room.':'Hold Come back. Steer the ball toward the coupler early, while there is room.'; }
  else if(o.d>.6){ msg='Slow it down and line up.'; sub=HAND.on?'Switch to SLOW: arm out, palm facing the ground.'+(S.easy?'':' Small steering corrections with ← →.'):'Hold Shift for Slow in the last metre. Small steering corrections.'; }
  else { msg='Almost there. Stop when the ball is under the socket.'; sub=HAND.on?'Signal STOP about 30 to 40 cm early (palm to the camera): the driver needs about a second. Hold it 1 s to park.':'Hold Stop for 1 s to have the driver park.'; }
  $('stLab').textContent=S.easy?'Easy: back the truck to the trailer':'Back the truck to the trailer';
  $('stMsg').textContent=msg; $('stSub').textContent=sub;
  $('sTime').textContent=`${S.t.toFixed(1)} s`; $('sSpd').textContent=`${Math.abs(tk.v).toFixed(2)} m/s`; $('sStops').textContent=S.stops; $('sAtt').textContent=S.attempt;
  let dt,ds,col;
  if(S.state==='crash'){ dt='Stopped hard'; ds='Contact with the trailer'; col='var(--bad)'; }
  else if(S.state==='parked'||hookOn()){ dt='In park'; ds=hookOn()?(S.hook.lightT>=0?'Light check in progress':'Engine running, waiting for you to hook up'):'Truck settled on the park pin'; col='var(--ok)'; }
  else if(c.stop){ dt=Math.abs(tk.v)>.01?'Braking':'Stopped, foot on brake'; ds=S.stopHeld>0&&o.d<DRV.parkRange?'Shifting to park…':o.d>=DRV.parkRange?'Too far from the trailer to park':'Holding'; col='var(--bad)'; }
  else if(tk.v<-.01){ dt=(c.slow?'Creeping back':'Reversing')+` ${Math.abs(tk.v).toFixed(2)} m/s`; ds=Math.abs(tk.d)>2*D2R?`Wheel turned ${tk.d>0?'for hitch right':'for hitch left'}`:'Wheel straight'; col='var(--acc)'; }
  else if(tk.v>.01){ dt='Pulling ahead'; ds=''; col='var(--warn)'; }
  else { dt='Stopped'; ds=SIGS.some(k=>S.sig[k])?'Reacting to your signal…':HAND.on&&!HAND.out?.anyHand?'Can\'t see the spotter. Waiting.':'No signal. Waiting for the spotter.'; col='var(--mute)'; }
  $('drvTxt').textContent=dt; $('drvSub').textContent=ds; $('drvDot').style.background=col;
  document.querySelectorAll('#sigs i').forEach(i=>i.classList.toggle('on',!!S.sig[i.dataset.s]));
  document.querySelectorAll('button.sig').forEach(b=>b.classList.toggle('held',!!S.sig[b.dataset.sig]));
  for(const k of ['back','slow','stop']) $(k+'Src').textContent=S.sig[k]&&S.src[k]?` · ${S.src[k]}`:'';
  const lr = Math.abs(o.lat)<.005?'centred':`${cm(o.lat)} ${o.lat>0?'right':'left'}`;
  $('rDist').textContent = o.d>=1?`${o.d.toFixed(2)} m`:cm(o.d);
  $('rLat').textContent = lr; $('rLon').textContent = o.lon>=0?(o.lon>=1?`${o.lon.toFixed(2)} m`:cm(o.lon)):`${cm(o.lon)} past`;
  $('rSteer').textContent = Math.abs(tk.d)<1*D2R?'straight':`${Math.round(Math.abs(tk.d)/D2R)}° ${tk.d>0?'→':'←'}`;
  $('guideBtn').classList.toggle('on',S.guide);
}

export { hud };
