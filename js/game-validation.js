// Temporary owner-requested validation flow. Game engines and media stay independent.
// Times below are matched source frames, not elapsed time since Play was clicked.
export const stoppingPoints=Object.freeze({});

export function attachValidationGate(frame,slug,isActive=()=>true){
 const point=stoppingPoints[slug];if(!point)throw new Error('No validation reference for '+slug);
 const w=frame.contentWindow,d=frame.contentDocument,engine=w.simulation;
 const stats={slug,point,status:'watching',matchedAt:null,matchedMediaTime:null,observedMediaTime:null,popupAt:null,redirectAt:null,delayMs:3000,errors:[]};
 const media=new Set([...d.querySelectorAll('video,audio'),engine.video,engine.music,engine.click].filter(Boolean));
 let frozen=false,disposed=false,raf=0,timer=0,held=null,decoding=null,popup=null,resolveDelay=null;
 const tickets=new Map(),removers=[];
 // Includes detached menu ambience created by an engine after startup.
 const originalPlay=w.HTMLMediaElement.prototype.play;
 function play(...args){media.add(this);return frozen?Promise.resolve():originalPlay.apply(this,args);}
 w.HTMLMediaElement.prototype.play=play;
 const pause=()=>{for(const el of media)try{el.pause();}catch{}};
 const prepare=()=>{
  if(!point.asset||decoding)return decoding;
  held=new w.Image();held.alt='';held.decoding='async';held.src='/assets/validation-stops/'+slug+'.webp';
  decoding=held.decode().catch(e=>{stats.errors.push(String(e));throw e;});return decoding;
 };
 const visible=el=>el&&el.complete&&el.naturalWidth>0&&!el.hidden&&w.getComputedStyle(el).display!=='none';
 function stateReady(){
  if(slug==='elden-ring')return engine.state?.screen===point.screen&&engine.state?.mode==='state'&&engine.state?.classChoice===point.classChoice&&visible(d.querySelector('#held-frame'))&&d.querySelector('#held-frame').src.endsWith('/class-0.png');
  if(slug==='hogwarts-legacy')return engine.state?.screen===point.screen&&engine.state?.mode==='state'&&engine.state?.preset===point.preset&&visible(d.querySelector('#held'))&&d.querySelector('#held').src.endsWith('/preset-9.png');
  if(engine.screen!==point.screen)return false;
  const state=engine.state||{};
  for(const key of ['row','mode','graphics','imageRow','hfr'])if(key in point&&state[key]!==point[key])return false;
  if(slug==='ea-sports-fc-27')return state.values?.intensity===6&&state.values?.brightness===5&&state.values?.contrast===5&&[...d.querySelectorAll('img.native-art')].every(im=>im.complete&&im.naturalWidth>0)&&visible(d.querySelector('#reference'));
  if(slug==='forza-horizon-5')return visible(d.querySelector('#surface'))&&d.querySelector('#surface').src.includes('setup-0-0');
  if(slug==='black-myth-wukong')return visible(d.querySelector('#state-frame'))&&d.querySelector('#state-frame').src.includes('setup-0-0');
  return engine.mode==='state'&&visible(d.querySelector('#held-frame'))&&d.querySelector('#held-frame').src.includes('image-brightness-on');
 }
 function correctVideo(v){
  if(point.screen&&engine.screen!==point.screen)return false;
  if(point.clip&&engine.clip!==point.clip)return false;
  const active=engine.currentVideo||engine.video?.element||engine.video;
  return (active===v||(v.currentSrc&&(active.currentSrc===v.currentSrc||active.src===v.currentSrc)))&&!v.hidden;
 }
 // New source-clock entries share their exact frame across original media and
 // the trimmed iOS compatibility file. Existing games keep their media clocks.
 function targetTime(v){
  if(!point.sourceClock)return point.mediaTime;
  const compatible=(v.currentSrc||v.src).includes('/game-ios.mp4');
  const offset=compatible?engine.graph.compatibilitySourceOffset:engine.graph.originalSourceOffset;
  return point.sourceTime-offset;
 }
 async function stop(v,time){
  if(disposed||frozen||!isActive())return;
  frozen=true;stats.status='freezing';stats.matchedAt=performance.now();stats.observedMediaTime=time??null;stats.matchedMediaTime=point.asset?(point.sourceClock?targetTime(v):(point.mediaTime??null)):(time??null);
  cancelAnimationFrame(raf);for(const [el,id]of tickets)el.cancelVideoFrameCallback?.(id);tickets.clear();pause();
  Object.defineProperty(w.navigator,'getGamepads',{configurable:true,value:()=>[]});
  const block=e=>{e.preventDefault();e.stopImmediatePropagation();};
  for(const target of [w,window])for(const name of ['keydown','keyup','pointerdown','pointerup','click','dblclick','touchstart','touchend','wheel']){target.addEventListener(name,block,{capture:true,passive:false});removers.push(()=>target.removeEventListener(name,block,{capture:true}));}
  const action=engine.input.action;if(action){engine.input.action=()=>{};removers.push(()=>{engine.input.action=action;});}
  d.getAnimations().forEach(a=>a.pause());
  const stage=engine.stage||d.body;stage.inert=true;
  if(point.asset){try{await prepare();if(disposed)return;Object.assign(held.style,{position:'fixed',inset:'0',width:'100%',height:'100%',objectFit:'contain',background:'#000',zIndex:'2147483645'});stage.append(held);}catch{stats.status='error';return;}}
  pause();
  if(point.popupDelayMs){
   stats.status='waiting';stats.waitStartedAt=performance.now();
   await new Promise(resolve=>{
    resolveDelay=resolve;
    const ready=()=>{const remaining=point.popupDelayMs-(performance.now()-stats.waitStartedAt);if(remaining>0){timer=setTimeout(ready,remaining);return;}resolve();};
    timer=setTimeout(ready,point.popupDelayMs);
   });
   resolveDelay=null;if(disposed)return;
  }
  popup=d.createElement('div');popup.id='game-validation-popup';popup.setAttribute('role','status');popup.setAttribute('aria-label','Please wait...');
  Object.assign(popup.style,{position:'fixed',left:'50%',bottom:'max(24px, 5vh)',transform:'translateX(-50%)',width:'min(60vw, 240px)',zIndex:'2147483647',pointerEvents:'none'});
  const panel=d.createElement('div');panel.className='validation-wait-panel';Object.assign(panel.style,{position:'relative',width:'100%'});
  // Original supplied dialog pixels only; unrelated artwork in pop.png is excluded.
  const art=new w.Image();art.src='/assets/validation-stops/please-wait.png';art.alt='Please wait...';Object.assign(art.style,{display:'block',width:'100%',height:'auto'});
  await art.decode();if(disposed)return;
  const track=d.createElement('div');track.className='validation-wait-track';track.setAttribute('aria-hidden','true');Object.assign(track.style,{position:'absolute',left:'12%',right:'12%',bottom:'13%',height:'2px',background:'rgba(255,255,255,.12)',overflow:'hidden'});
  const line=d.createElement('i');line.className='validation-wait-line';Object.assign(line.style,{position:'absolute',top:'0',bottom:'0',left:'-35%',width:'35%',background:'#fff'});track.append(line);
  panel.append(art,track);popup.append(panel);stage.append(popup);
  // Reuse the dashboard's native indeterminate-line keyframes and easing
  // (overlays.css .toast-bar.indeterminate / @keyframes indet), plus fadeUp.
  panel.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'ease-out',fill:'both'});
  line.animate([{left:'-35%'},{left:'100%'}],{duration:1200,easing:'cubic-bezier(0.65, 0, 0.35, 1)',iterations:Infinity});
  stats.status='popup';
  raf=requestAnimationFrame(()=>{
   stats.popupAt=performance.now();
   const redirect=()=>{
    if(disposed)return;
    const now=performance.now(),remaining=3000-(now-stats.popupAt);
    // Firefox's clock precision/timer rounding can otherwise report a callback
    // one millisecond early. Never redirect before the full 3,000 ms deadline.
    if(remaining>0){timer=setTimeout(redirect,remaining);return;}
    stats.redirectAt=now;stats.status='redirecting';window.dispatchEvent(new CustomEvent('game-validation-redirect',{detail:{...stats,measuredDelayMs:stats.redirectAt-stats.popupAt}}));window.location.assign('/validation/');
   };
   timer=setTimeout(redirect,3000);
  });
 }
 function watchVideo(v){
  if(tickets.has(v)||!v.requestVideoFrameCallback)return;
  const tick=(_now,metadata)=>{
   tickets.delete(v);if(disposed||frozen)return;
   if(isActive()&&correctVideo(v)){
    // Firefox may report a decoder presentation timestamp ahead of the live
    // media clock after seeking. Never use that timestamp to stop early.
    const current=v.currentTime,left=targetTime(v)-current;if(left<5)prepare()?.catch(()=>{});
    if(left<=0){stop(v,current);return;}
   }
   tickets.set(v,v.requestVideoFrameCallback(tick));
  };
  tickets.set(v,v.requestVideoFrameCallback(tick));
 }
 function poll(){
  if(disposed||frozen)return;
  if(isActive()){
   if(point.kind==='state'){
    if(point.asset&&engine.screen==='title')prepare()?.catch(()=>{});
    if(stateReady()){stop();return;}
   }else for(const v of d.querySelectorAll('video')){
    watchVideo(v);
    // Media time remains authoritative if a busy decoder drops the exact
    // presentation callback. The held image is still the exact source frame.
    if(correctVideo(v)&&v.readyState>=2&&!v.seeking){
     const left=targetTime(v)-v.currentTime;
     if(left<5)prepare()?.catch(()=>{});
     if(left<=0){stop(v,v.currentTime);return;}
    }
   }
  }
  raf=requestAnimationFrame(poll);
 }
 raf=requestAnimationFrame(poll);
 return Object.freeze({stats,get frozen(){return frozen;},dispose(){disposed=true;clearTimeout(timer);resolveDelay?.();resolveDelay=null;cancelAnimationFrame(raf);for(const [v,id]of tickets)v.cancelVideoFrameCallback?.(id);removers.forEach(fn=>fn());if(w.HTMLMediaElement.prototype.play===play)w.HTMLMediaElement.prototype.play=originalPlay;held?.remove();popup?.getAnimations({subtree:true}).forEach(a=>a.cancel());popup?.remove();}});
}
