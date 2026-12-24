import { S } from '../sim/state.js';

// ================= UI HELPERS =================
const $ = id => document.getElementById(id);
let toastT=0; function toast(m,ms=1800){ const t=$('toast'); t.innerHTML=m; t.style.display='block'; clearTimeout(toastT); toastT=setTimeout(()=>t.style.display='none',ms); }
function hideToast(){ clearTimeout(toastT); $('toast').style.display='none'; }
function coach(key,msg,every=6){ if(S.t-(S.toastAt[key]??-99)<every) return; S.toastAt[key]=S.t; toast(msg,2200); }

export { $, toastT, toast, hideToast, coach };
