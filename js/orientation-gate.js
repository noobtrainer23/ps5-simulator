// Basic browser-UI deterrents only. Secrets and privileged logic do not belong here.
(()=>{
 'use strict';
 const installed=Symbol.for('gamesimu.clientDeterrents.v1');
 function install(w){
  try{
   if(/^\/validation(?:\/|$)/.test(w.location.pathname)||w[installed])return;
   w[installed]=true;
   w.addEventListener('contextmenu',e=>{e.preventDefault();},{capture:true,passive:false});
   w.addEventListener('keydown',e=>{
    const key=(e.key||'').toLowerCase(),code=e.code||'';
    const ctrl=e.ctrlKey&&!e.altKey&&!e.metaKey;
    const source=ctrl&&!e.shiftKey&&(key==='u'||code==='KeyU');
    const tools=ctrl&&e.shiftKey&&(['i','j','c'].includes(key)||['KeyI','KeyJ','KeyC'].includes(code));
    if(key==='f12'||code==='F12'||source||tools){e.preventDefault();e.stopImmediatePropagation();}
   },{capture:true,passive:false});
   // Local preview support; production also installs this before each game script.
   const watched=new WeakSet();
   function watch(frame){
    if(!frame||frame.id!=='browser-game'||watched.has(frame))return;
    const url=new URL(frame.getAttribute('src')||'',w.location.href);
    if(url.origin!==w.location.origin||!url.pathname.startsWith('/simulations/'))return;
    watched.add(frame);frame.addEventListener('load',()=>{try{install(frame.contentWindow);}catch{}});
    try{install(frame.contentWindow);}catch{}
   }
   w.document.querySelectorAll('iframe#browser-game').forEach(watch);
   new w.MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(node.nodeType!==1)continue;if(node.matches?.('iframe#browser-game'))watch(node);node.querySelectorAll?.('iframe#browser-game').forEach(watch);}}).observe(w.document.documentElement,{childList:true,subtree:true});
  }catch{}
 }
 install(window);
})();
