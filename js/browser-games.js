// Local browser-game host. The existing simulation is mounted unchanged.
// Only this fixed browser-game route is launchable; no native transport.
import { externalAction, setGamepadPolling, setGamepadActionsSuppressed } from './input.js';
import { state } from './state.js';
import { attachValidationGate } from './game-validation.js';

// Open FivePlay's game page directly in Sandbox mode and skip its launcher.
// Without intro=0 it opens with Rockstar's intro video, then its loading screen.
// The query also selects FivePlay's low-memory, low-data profile: 1280x720
// back buffer, 30 FPS, no shadows, effects or long-distance streaming. This
// keeps GPU memory and network use low on weak machines.
// On a local server use the same-port mirror; it hides FivePlay's toolbar.
const GTAV_PATH='/game.html?mode=sandbox&low=1&res=1280x720&fps=30&shadows=0'
  +'&waterquality=0&postfx=0&motionblur=0&dof=0&drawdistance=200'
  +'&fogvolumes=0&particleshadows=0&longshadows=0&flightstreaming=0&distantlights=0';
const LOCAL_FP_HOST=/^(localhost|127\.0\.0\.1)$/i.test(location.hostname);
const GTAV_URL=LOCAL_FP_HOST&&location.protocol==='http:'?`http://fiveplay.localhost:${location.port||80}${GTAV_PATH}`:`https://v2.fiveplay.lol${GTAV_PATH}`;
// Minecraft opens the Bedrock edition of Eaglercraft (the "Bedrock" entry on
// eaglercraft.com/play). That site refuses framing, so this project keeps the
// same Bedrock client page in simulations/minecraft-bedrock/. Serving it from
// this site makes the frame same-origin, so the gamepad translator can send
// keys and mouse events straight into the game (menus and gameplay). The client
// still downloads its 143 MB package from its own package host, once, and keeps
// it in this site's browser cache.
const MINECRAFT_URL='simulations/minecraft-bedrock/index.html';
// Red Dead Redemption runs in PlayTab's browser emulator (ps2.playtab.fun/X_RDR).
// On a local server the same-port mirror keeps it cross-origin isolated, starts
// the game directly and lets its service worker keep the disc data on the device.
const RDR_URL=LOCAL_FP_HOST&&location.protocol==='http:'?`http://rdr.localhost:${location.port||80}/X_RDR/?nopause=1`:'https://bigpicture.playtab.fun/playing/red-dead-redemption';
// GTA VI opens the site's own fan-made GTA-style browser demo (MIT, gta7).
// The relative path keeps it working under the GitHub Pages subfolder.
const GTAVI_URL='simulations/grand-theft-auto-vi/index.html?autostart=1&v=2';
const games=Object.freeze({
  'browser-grand-theft-auto-v':{title:'Grand Theft Auto V',external:true,url:GTAV_URL},
  'browser-minecraft':{title:'Minecraft',external:true,url:MINECRAFT_URL},
  'browser-red-dead-redemption':{title:'Red Dead Redemption',external:true,url:RDR_URL},
  'browser-grand-theft-auto-vi':{title:'Grand Theft Auto VI',external:true,url:GTAVI_URL},
});
let id='';
let router,quick,frame=null,active=false,send=null,since=0,paused=true;
let media=[],resumeMedia=[],loading=false,validationGate=null,guideButton=null,brandCover=null,brandDismissed=false,brandTimer=0;
// Loading stage reported by the mirrored GTA V page: intro video, title screen, ready.
let stage='',heard=false,abortLoad=null,rdrReady=null,rdrSawReady=false;
// Covers FivePlay's loading-screen logo (1280x720 stage: left 95, top 492.5,
// 186 px) with the classic wide Grand Theft Auto V logo.
const FP_LOGO_BOX={stageW:1280,stageH:720,x:48,y:470,w:360,h:210,radius:14};
export function browserGameConsumes(action){return active&&(validationGate?.frozen||(!quick?.ctl&&action!=='guide'));}

function positionBrandCover(){
  if(!brandCover||brandCover.hidden||!frame)return;
  const w=frame.clientWidth||innerWidth,h=frame.clientHeight||innerHeight;
  const s=Math.min(w/FP_LOGO_BOX.stageW,h/FP_LOGO_BOX.stageH),box=frame.getBoundingClientRect();
  const x=box.left+(w-FP_LOGO_BOX.stageW*s)/2+FP_LOGO_BOX.x*s;
  const y=box.top+(h-FP_LOGO_BOX.stageH*s)/2+FP_LOGO_BOX.y*s;
  Object.assign(brandCover.style,{left:x+'px',top:y+'px',width:FP_LOGO_BOX.w*s+'px',height:FP_LOGO_BOX.h*s+'px',borderRadius:FP_LOGO_BOX.radius*s+'px'});
}
function dismissBrandCover(){
  if(!brandCover||brandCover.hidden)return;
  brandCover.hidden=true;brandDismissed=true;clearTimeout(brandTimer);brandTimer=0;
}
function ensureBrandCover(){
  if(brandCover)return brandCover;
  const el=document.createElement('div');el.id='gtav-loading-brand';el.hidden=true;el.setAttribute('aria-hidden','true');
  const img=document.createElement('img');img.src='assets/library/browser-grand-theft-auto-v/logo.png';img.alt='';
  el.append(img);document.body.append(el);brandCover=el;
  window.addEventListener('resize',positionBrandCover);
  window.addEventListener('keydown',e=>{if(active&&games[id]?.external&&!['F1','Home','`'].includes(e.key))dismissBrandCover();},true);
  return el;
}
// The GTA V tile sits on FivePlay's loading-screen logo place, never on the
// Rockstar intro video.
function showBrandCover(){
  // Only the FivePlay page has a loading-screen logo slot to cover.
  if(id!=='browser-grand-theft-auto-v'||!active||brandDismissed||stage==='intro')return;
  const el=ensureBrandCover();el.hidden=false;positionBrandCover();
  clearTimeout(brandTimer);brandTimer=setTimeout(dismissBrandCover,300000);
}
function ensureGuideButton(){
  if(guideButton)return guideButton;
  const button=document.createElement('button');
  button.id='browser-game-guide';button.type='button';button.textContent='PS';
  button.title='PlayStation menu';button.setAttribute('aria-label','PlayStation menu');
  button.addEventListener('click',()=>{if(!active)return;externalAction('guide');sync();});
  document.body.append(button);guideButton=button;return button;
}
function focusState(){send?.('window:state',{fullscreen:!!document.fullscreenElement,focused:!active&&document.hasFocus()});}
// Keyboard and pointer events only reach the game while its iframe has focus.
// The game is cross-origin, so the host cannot forward keys: move focus into it.
function focusGameFrame(){
  if(!frame||frame.hidden||!active||quick?.ctl)return;
  try{frame.focus({preventScroll:true});}catch{try{frame.focus();}catch{}}
  try{frame.contentWindow?.focus?.();}catch{}
}
// The launch screen (art, logo and "Starting…") stays up while the game page
// loads. Keep the frame hidden until that screen starts fading out (#app drops
// .launching), so the game shows up beneath it.
function showAfterLaunch(child){
  const app=document.getElementById('app');
  if(!app?.classList.contains('launching')){show();return;}
  const observer=new MutationObserver(()=>{
    if(app.classList.contains('launching'))return;
    observer.disconnect();
    if(frame===child)show();
  });
  observer.observe(app,{attributes:true,attributeFilter:['class']});
}
function sync(){
  if(!frame)return;
  const suspend=!active||!!quick?.ctl||document.hidden||!!window.GameSimuOrientation?.blocked;
  if(suspend!==paused){
    paused=suspend;
    if(suspend){resumeMedia=media.filter(el=>!el.paused);for(const el of media)el.pause();if(document.fullscreenElement===frame&&!window.GameSimuOrientation?.blocked)document.exitFullscreen().catch(()=>{});const app=document.getElementById('app');app.tabIndex=-1;app.focus({preventScroll:true});}
    else{for(const el of resumeMedia)el.play().catch(()=>{});resumeMedia=[];if(games[id]?.external)focusGameFrame();else{try{frame.contentWindow.focus();}catch{}}}
  }
}
function show(){
  active=true;frame.hidden=false;frame.style.opacity='1';frame.style.pointerEvents='auto';
  if(guideButton)guideButton.hidden=!games[id]?.external;
  // Keep the host reading the controller (so the browser activates it) but do
  // not let it act on the presses; translate them into the game instead.
  if(!(state.passthrough&&state.passthrough.enabled))setGamepadActionsSuppressed(true);
  startGamepadTranslator();
  showBrandCover();
  sync();focusState();
  if(games[id]?.external){focusGameFrame();requestAnimationFrame(focusGameFrame);}
  showGamepadHint();
  if(history.state?.browserGame!==id)history.pushState({browserGame:id},'');
}
function hide({back=true}={}){
  if(!frame)return;
  // A finished gate owns parent-window capture listeners and a redirect timer.
  // Hiding its iframe alone leaves Home unable to receive trusted touches.
  if(validationGate?.frozen){closeBrowserGame(id,{back});return;}
  active=false;if(guideButton)guideButton.hidden=true;if(brandCover)brandCover.hidden=true;
  stopGamepadTranslator();
  // Hand gamepad control back to the host now that the game is gone.
  if(!(state.passthrough&&state.passthrough.enabled))setGamepadActionsSuppressed(false);
  hideGamepadHint();
  sync();frame.hidden=true;frame.style.opacity='0';frame.style.pointerEvents='none';focusState();
  if(back&&history.state?.browserGame===id)history.back();
}

function showGamepadHint(){
  hideGamepadHint();
  const el=document.createElement('div');
  el.id='browser-gamepad-hint';
  el.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:999;background:rgba(0,0,0,.75);color:#fff;padding:10px 16px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;max-width:90vw;text-align:center;pointer-events:auto;cursor:pointer;';
  el.textContent=id==='browser-minecraft'
    ? 'Kontrolcü: oyun alanına bir kez tıklayın, sonra kolda bir tuşa basın. Yuvarlak imleç yalnız menülerde (envanter, craft, ayarlar) görünür; sol çubuk imleci oynatır, Cross (A) tıklar. Oyun içinde imleç gizlenir: sağ çubuk bakışı çevirir, D-pad sol/sağ alttaki eşyayı değiştirir. (Kapatmak için tıklayın)'
    : 'Kontrolcü için: oyun alanına bir kez tıklayın, sonra kontrolcüde bir tuşa basın. (Kapatmak için tıklayın)';
  el.addEventListener('click',hideGamepadHint);
  document.body.appendChild(el);
  setTimeout(hideGamepadHint,9000);
}
function hideGamepadHint(){
  const el=document.getElementById('browser-gamepad-hint');
  if(el)el.remove();
}

export function attachBrowserGames(r,q){
  router=r;quick=q;
  // Original Control Center actions retain their navigation and transitions.
  for(const key of ['home','open','openSearch']){
    const original=router[key];
    router[key]=function(...args){if(active)hide();return original.apply(this,args);};
  }
  new MutationObserver(sync).observe(document.getElementById('overlays'),{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('gamesimu-orientation-change',sync);
  // The mirrored GTA V page reports its loading stages: the Rockstar intro
  // video, the loading screen (logo tile), or the game itself (tile leaves).
  window.addEventListener('message',event=>{
    const data=event.data;
    if(data?.source==='rdr-iframe'){
      if(data.type==='ready'){rdrSawReady=true;const done=rdrReady;rdrReady=null;done?.();}
      else if(data.type==='status'&&frame&&id==='browser-red-dead-redemption'){
        const s=document.querySelector('.launch-overlay .launch-status span');
        if(s&&data.text){s.dataset.base=String(data.text);s.textContent=s.dataset.base+(s.dataset.pct?' '+s.dataset.pct+'%':'');}
      }
      else if(data.type==='progress'&&frame&&id==='browser-red-dead-redemption'){
        const s=document.querySelector('.launch-overlay .launch-status span');
        if(s){const pct=Math.max(0,Math.min(100,Number(data.percent)||0));if(!s.dataset.base)s.dataset.base=s.textContent||'';s.dataset.pct=String(pct);s.textContent=s.dataset.base+' '+pct+'%';}
      }
      return;
    }
    if(data?.source!=='gtav-iframe')return;
    heard=true;
    if(data.type==='intro'){stage='intro';if(brandCover)brandCover.hidden=true;}
    else if(data.type==='title'){stage='title';showBrandCover();}
    else if(data.type==='ready'){stage='ready';dismissBrandCover();focusGameFrame();}
  });
  // A click on the host page (outside the full-screen frame) takes focus away
  // from the game. Give it back, except for the PS menu button and its overlay.
  document.addEventListener('pointerdown',event=>{
    if(!active||!games[id]?.external||event.target===guideButton)return;
    setTimeout(focusGameFrame,0);
  },true);
  window.addEventListener('popstate',()=>{
    if(active&&history.state?.browserGame!==id){quick.close();hide({back:false});router.home();}
  });
  // Safari can restore the completed session's JS heap after /validation/.
  // Release its input capture before Home is used again; do not navigate back.
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&validationGate?.frozen){closeBrowserGame(id,{back:false});router.home();}
  });
  // Keep the embedded game's canvas sized to the frame: dispatch a resize
  // after the host window changes size (fixes blurry Minecraft on first load).
  window.addEventListener("resize",()=>{if(active&&frame?.contentWindow){try{frame.contentWindow.dispatchEvent(new Event("resize"));}catch{}}});
  document.addEventListener("fullscreenchange",()=>{if(active&&frame?.contentWindow){try{frame.contentWindow.dispatchEvent(new Event("resize"));}catch{}}});
  // The PS/Guide button stays with the host while the game's own input loop
  // handles its other controls. Parent input polling remains the original code.
  const poll=()=>{
    if(active)sync();
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
  window.browserGameSession=Object.freeze({get active(){return active;},get validation(){return validationGate?.stats||null;},running(){return frame?[{id,since}]:[];}});
}

export async function launchBrowserGame(gameId,emit){
  if(!Object.hasOwn(games,gameId)||!router)throw new Error('Browser game unavailable.');
  if(frame&&gameId!==id)throw new Error('Close the current browser game before starting another.');
  id=gameId;
  if(frame){show();emit('game:started',{id});return true;}
  if(loading)throw new Error('Browser game is starting.');
  loading=true;send=emit;since=Date.now();rdrSawReady=false;
  const cfg=games[id];
  const child=document.createElement('iframe');
  child.id='browser-game';child.title=cfg.title;
  child.allow='autoplay; fullscreen; gamepad; cross-origin-isolated';
  // Minecraft is same-origin (simulations/minecraft-bedrock/) so it shares the
  // site's isolation headers and its package cache; it needs no credentialless frame.
  child.style.opacity='0';child.style.pointerEvents='none';if(!cfg.external)child.style.opacity='0';frame=child;
  // FivePlay's GTA V launcher is a separate origin. Show it in the iframe and
  // let the page run its own loader; the host only provides the PS menu button.
  if(cfg.external){
    ensureGuideButton();
    child.addEventListener('load',()=>{
      focusGameFrame();setTimeout(focusGameFrame,150);
      // Nudge the embedded client to resize its canvas (fixes blur on first load, e.g. Minecraft).
      const nudge=()=>{if(frame?.contentWindow){try{frame.contentWindow.dispatchEvent(new Event("resize"));}catch{}try{frame.contentWindow.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true}));}catch{}try{frame.contentWindow.focus();}catch{}}}
      setTimeout(nudge,300);setTimeout(nudge,1200);setTimeout(nudge,3000);
      // A page without the mirror's stage messages (the static host) cannot say
      // when its loading screen ends, so keep the logo tile over it for a while,
      // then let the game show through.
      if(!heard)setTimeout(()=>{if(!heard)dismissBrandCover();},25000);
    });
    child.src=cfg.url;
    try{
      await new Promise((resolve,reject)=>{
        const isRdr=id==='browser-red-dead-redemption';
        const timer=setTimeout(()=>{abortLoad=null;reject(new Error('The game took too long to load. Check your internet connection and try again.'));},isRdr?900000:60000);
        const settle=(fn,value)=>{abortLoad=null;clearTimeout(timer);fn(value);};
        abortLoad=()=>{const error=new Error('Launch cancelled.');error.cancelled=true;settle(reject,error);};
        child.onload=()=>{focusGameFrame();if(isRdr){if(rdrSawReady)return settle(resolve);rdrReady=()=>settle(resolve);abortLoad=()=>{rdrReady=null;const error=new Error('Launch cancelled.');error.cancelled=true;settle(reject,error);};return;}settle(resolve);};
        child.onerror=()=>{settle(reject,new Error('The game could not load. Check your internet connection and try again.'));};
        document.body.append(child);
        showAfterLaunch(child);
      });
      child.style.removeProperty('opacity');
      emit('game:running',[{id,since}]);emit('game:started',{id});
      return true;
    }catch(error){closeBrowserGame(id);throw error;}
    finally{loading=false;abortLoad=null;}
  }
  child.src='/simulations/'+cfg.slug+'/index.html';
  try{
    await new Promise((resolve,reject)=>{
      let elapsed=0,lastTick=performance.now();const timeout=setInterval(()=>{const now=performance.now();if(!window.GameSimuOrientation?.blocked)elapsed+=now-lastTick;lastTick=now;if(elapsed>=60000){clearInterval(timeout);reject(new Error('The simulation did not finish loading.'));}},1000);let bound=false;
      child.onerror=()=>{clearInterval(timeout);reject(new Error('The simulation could not load.'));};
      const wait=()=>{
          if(bound)return;
          if(frame!==child){clearInterval(timeout);return reject(new Error('Launch cancelled.'));}
          let engine;try{engine=child.contentWindow.simulation;}catch{clearInterval(timeout);reject(new Error('The simulation could not load.'));return;}
          if(!engine?.input)return requestAnimationFrame(wait);
          bound=true;
          validationGate=games[id].validation===false?null:attachValidationGate(child,games[id].slug,()=>active&&!quick?.ctl&&!document.hidden&&!window.GameSimuOrientation?.blocked);
          media=[engine.video,engine.music,engine.click];
          const pads=child.contentWindow.navigator.getGamepads?.bind(child.contentWindow.navigator);
          // Isolated embedding adapter: do not change the simulation's modules.
          if(pads)Object.defineProperty(child.contentWindow.navigator,'getGamepads',{configurable:true,value:()=>paused?[]:pads()});
          for(const el of media)el.addEventListener('play',()=>{if(paused)el.pause();});
          child.contentDocument.addEventListener('keydown',e=>{
            if(['Home','F1','`'].includes(e.key)){
              e.preventDefault();e.stopImmediatePropagation();
              if(!e.repeat)externalAction('guide');
              sync();
            }else if(paused){e.preventDefault();e.stopImmediatePropagation();}
          },true);
          // Guide from a focused game iframe is also handled by the dashboard's
          // unchanged parent gamepad loop; it must not be delivered twice here.
          resumeMedia=media.filter(el=>!el.paused);
          paused=true;show();engine.unlockAudio();
          // Do not wait for window.load (which includes large poster images).
          // Mount early so startup cannot advance invisibly, then reveal the
          // existing iframe only when an original picture is decoded.
          const reveal=()=>{
            if(frame!==child){clearInterval(timeout);return reject(new Error('Launch cancelled.'));}
            const videos=[...child.contentDocument.querySelectorAll('video')];
            const videoReady=videos.some(v=>!v.paused&&!v.hidden&&v.readyState>=2&&!v.seeking);
            const imageReady=[...child.contentDocument.querySelectorAll('#reference,#state-frame,#held-frame')].some(im=>im.complete&&im.naturalWidth&&!im.hidden&&im.getClientRects().length);
            if(videoReady||imageReady){child.style.removeProperty('opacity');clearInterval(timeout);resolve();}
            else requestAnimationFrame(reveal);
          };reveal();
      };
      child.onload=wait;
      document.body.append(child);requestAnimationFrame(wait);
    });
    emit('game:running',[{id,since}]);emit('game:started',{id});
    return true;
  }catch(error){closeBrowserGame(id);throw error;}
  finally{loading=false;}
}
export async function resumeBrowserGame(gameId){
  if(gameId!==id||!frame)return {continued:false};
  quick.close();show();return {continued:true};
}
/** Back on the launch screen: stop a browser game that is still loading. */
export function cancelBrowserGame(){
  if(!frame||active)return false;
  abortLoad?.();
  return closeBrowserGame(id,{back:false});
}
export function closeBrowserGame(gameId,{back=true}={}){
  if(gameId!==id)return false;
  validationGate?.dispose();validationGate=null;
  brandDismissed=false;clearTimeout(brandTimer);brandTimer=0;if(brandCover)brandCover.hidden=true;
  stage='';heard=false;abortLoad=null;rdrReady=null;rdrSawReady=false;
  hide({back});
  let engine=null;try{engine=frame?.contentWindow?.simulation;}catch{}
  try{engine?.input?.destroy?.();if(engine?.destroy&&engine.destroy!==engine.input?.destroy)engine.destroy();}finally{
    try{frame?.contentWindow?.GameSimuMedia?.dispose();}catch{}
    hideGamepadHint();
    for(const el of media)el.pause();frame?.remove();frame=null;media=[];resumeMedia=[];
    if(guideButton)guideButton.hidden=true;
  }
  send?.('game:running',[]);return true;
}

/* ------------------------------------------------------------------ */
/* Gamepad -> keyboard/mouse translation for embedded browser games    */
/* ------------------------------------------------------------------ */
let translatorRaf = 0;
const pressedKeys = new Set();
// Minecraft is same-origin. Its Bedrock client has no gamepad code, so it gets
// controller events as keyboard keys, mouse buttons and an on-screen pointer
// for its mouse-only menus.
const mcCursor = { x: 0, y: 0, shown: false, el: null, init: false };
const mcMouse = { left: false, right: false };
const mcHotbar = { prev: false, next: false };

function keyNameFromCode(code) {
  return ({ KeyW:'w', KeyA:'a', KeyS:'s', KeyD:'d', Space:' ', Escape:'Escape',
    ArrowUp:'ArrowUp', ArrowDown:'ArrowDown', ArrowLeft:'ArrowLeft', ArrowRight:'ArrowRight',
    KeyE:'e', KeyF:'f', ShiftLeft:'Shift', ControlLeft:'Control', Tab:'Tab' })[code] || code;
}
function keyCodeFromCode(code) {
  return ({ KeyW:87, KeyA:65, KeyS:83, KeyD:68, Space:32, Escape:27,
    ArrowUp:38, ArrowDown:40, ArrowLeft:37, ArrowRight:39, KeyE:69, KeyF:70,
    ShiftLeft:16, ControlLeft:17, Tab:9 })[code] || 0;
}
function dispatchKeyEvent(type, code) {
  if (!frame?.contentWindow) return;
  const key = keyNameFromCode(code);
  const keyCode = keyCodeFromCode(code);
  try { frame.contentWindow.postMessage({ source: 'gamesimu-gamepad', type, code, key, keyCode }, '*'); } catch {}
  // Same-origin game frames (Minecraft, local mirrors) receive the event directly.
  try {
    const Win = frame.contentWindow;
    const EventCtor = Win.KeyboardEvent || KeyboardEvent;
    Win.dispatchEvent(new EventCtor(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true }));
  } catch {}
}
function mcFrameDoc() {
  if (!frame) return null;
  try { const doc = frame.contentDocument; return doc && doc.querySelector('canvas') ? doc : null; } catch { return null; }
}
function ensureMcCursor() {
  if (mcCursor.el) return mcCursor.el;
  const el = document.createElement('div');
  el.id = 'mc-gamepad-cursor'; el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;z-index:245;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.55),inset 0 0 0 3px rgba(0,0,0,.35);background:rgba(255,255,255,.2);pointer-events:none;display:none;';
  document.body.append(el); mcCursor.el = el; return el;
}
function mcEnsureCursorInit() {
  if (mcCursor.init || !frame) return;
  mcCursor.x = (frame.clientWidth || innerWidth) / 2;
  mcCursor.y = (frame.clientHeight || innerHeight) / 2;
  mcCursor.init = true;
}
function showMcCursor() {
  if (!frame) return;
  mcEnsureCursorInit();
  const w = frame.clientWidth || innerWidth, h = frame.clientHeight || innerHeight;
  mcCursor.x = Math.max(4, Math.min(w - 4, mcCursor.x));
  mcCursor.y = Math.max(4, Math.min(h - 4, mcCursor.y));
  const el = ensureMcCursor(), r = frame.getBoundingClientRect();
  el.style.display = 'block';
  el.style.left = (r.left + mcCursor.x) + 'px';
  el.style.top = (r.top + mcCursor.y) + 'px';
  mcCursor.shown = true;
}
function hideMcCursor() {
  if (mcCursor.el && mcCursor.shown) { mcCursor.el.style.display = 'none'; mcCursor.shown = false; }
}
function mcMoveCursor(dx, dy, sendMouse = true) {
  const doc = mcFrameDoc(); if (!doc) return;
  mcEnsureCursorInit();
  const w = frame.clientWidth || innerWidth, h = frame.clientHeight || innerHeight;
  mcCursor.x = Math.max(4, Math.min(w - 4, mcCursor.x + dx));
  mcCursor.y = Math.max(4, Math.min(h - 4, mcCursor.y + dy));
  if (sendMouse) {
    // Menus draw their own pointer from a mouse move over the canvas.
    const canvas = doc.querySelector('canvas');
    try {
      const Win = doc.defaultView || frame.contentWindow;
      const EventCtor = Win.MouseEvent || MouseEvent;
      canvas.dispatchEvent(new EventCtor('mousemove', { bubbles: true, cancelable: true, clientX: mcCursor.x, clientY: mcCursor.y, buttons: 0 }));
    } catch {}
  }
  showMcCursor();
}
// The client calls cronusCursor(true) in a world (mouse captured) and
// cronusCursor(false) in its menus (title, inventory, crafting, settings).
function mcInWorld(doc) {
  if (!doc) return false;
  try {
    const w = doc.defaultView || frame?.contentWindow;
    if (w && typeof w.cronusWorld === 'boolean') return w.cronusWorld;
    return !!doc.pointerLockElement;
  } catch { return false; }
}
// In a world the round pointer is hidden; park it in the center for the next menu.
function mcParkCursor() {
  if (!frame) return;
  mcCursor.x = (frame.clientWidth || innerWidth) / 2;
  mcCursor.y = (frame.clientHeight || innerHeight) / 2;
  hideMcCursor();
}
// One wheel step (60 units) selects the next or previous hotbar slot.
function mcScrollHotbar(step) {
  const doc = mcFrameDoc(); if (!doc) return;
  const canvas = doc.querySelector('canvas');
  try {
    const Win = doc.defaultView || frame.contentWindow;
    const EventCtor = Win.WheelEvent || WheelEvent;
    canvas.dispatchEvent(new EventCtor('wheel', { deltaY: step * 60, deltaMode: 0, bubbles: true, cancelable: true }));
  } catch {}
}
function mcMouseEvent(type, button, x, y) {
  const doc = mcFrameDoc(); if (!doc) return;
  const canvas = doc.querySelector('canvas');
  try {
    const Win = doc.defaultView || frame.contentWindow;
    const EventCtor = Win.MouseEvent || MouseEvent;
    canvas.dispatchEvent(new EventCtor(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button, buttons: type === 'mousedown' ? (button === 0 ? 1 : 2) : 0 }));
  } catch {}
}
function mcButtonCenter() {
  mcEnsureCursorInit();
  return { x: mcCursor.x, y: mcCursor.y };
}
function translateGamepadFrame() {
  if (!active || !frame) { translatorRaf = 0; return; }
  const mc = id === 'browser-minecraft';
  const mcDoc = mc ? mcFrameDoc() : null;
  const mcWorld = !!mcDoc && mcInWorld(mcDoc);
  // The round pointer is the mouse only in Minecraft menus (title, inventory,
  // crafting, settings). In a world it is hidden; the right stick turns the view.
  if (mc && mcDoc) { if (mcWorld) mcParkCursor(); else showMcCursor(); }
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = null;
  for (const p of pads) if (p && p.connected) { pad = p; break; }
  const desired = new Set();
  const pressed = (i) => !!(pad && (pad.buttons[i]?.pressed || (pad.buttons[i]?.value || 0) > 0.4));
  let wantLeft = false, wantRight = false;
  if (pad) {
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes || [];
    const t = 0.35;
    if (ly < -t) desired.add('KeyW');
    if (ly > t) desired.add('KeyS');
    if (lx < -t) desired.add('KeyA');
    if (lx > t) desired.add('KeyD');
    if (pad.buttons[12]?.pressed) desired.add('ArrowUp');
    if (pad.buttons[13]?.pressed) desired.add('ArrowDown');
    if (pad.buttons[14]?.pressed && !mcWorld) desired.add('ArrowLeft');
    if (pad.buttons[15]?.pressed && !mcWorld) desired.add('ArrowRight');
    if (pad.buttons[0]?.pressed) desired.add('Space');
    if (pad.buttons[1]?.pressed) desired.add('Escape');
    if (pad.buttons[2]?.pressed) desired.add('KeyE');
    if (pad.buttons[3]?.pressed) desired.add('KeyF');
    if (pad.buttons[4]?.pressed) desired.add('ShiftLeft');
    if (pad.buttons[5]?.pressed) desired.add('KeyE');
    if (pad.buttons[8]?.pressed) desired.add('Tab');
    if (pad.buttons[9]?.pressed) desired.add('Escape');
    if (pad.buttons[10]?.pressed) desired.add('ShiftLeft');
    if (pad.buttons[11]?.pressed) desired.add('ControlLeft');
    const mx = Math.round((rx || 0) * 14);
    const my = Math.round((ry || 0) * 14);
    if (mc && mcDoc && !mcWorld) {
      // Minecraft menus are mouse-only: both sticks move the round pointer,
      // Cross (or R2) left-clicks it and L2 right-clicks it.
      const dx = Math.round(lx * 11 + (rx || 0) * 17);
      const dy = Math.round(ly * 11 + (ry || 0) * 17);
      if (dx || dy) mcMoveCursor(dx, dy);
      wantLeft = pressed(7) || !!pad.buttons[0]?.pressed;
      wantRight = pressed(6);
    } else {
      if (mc) {
        // In a world: triggers attack and use. D-pad left/right change the
        // hotbar slot (one wheel step per press).
        wantLeft = pressed(7);
        wantRight = pressed(6);
        const prev = !!pad.buttons[14]?.pressed, next = !!pad.buttons[15]?.pressed;
        if (prev !== mcHotbar.prev) { mcHotbar.prev = prev; if (prev) mcScrollHotbar(-1); }
        if (next !== mcHotbar.next) { mcHotbar.next = next; if (next) mcScrollHotbar(1); }
      }
      if (mx || my) {
        try { frame.contentWindow.postMessage({ source: 'gamesimu-gamepad', type: 'mousemove', movementX: mx, movementY: my }, '*'); } catch {}
        try {
          const Win = frame.contentWindow;
          const EventCtor = Win.MouseEvent || MouseEvent;
          const ev = new EventCtor('mousemove', { movementX: mx, movementY: my, bubbles: true, cancelable: true });
          // Older engines ignore movementX/movementY in the constructor options.
          if (ev.movementX !== mx) { try { Object.defineProperty(ev, 'movementX', { value: mx }); } catch {} }
          if (ev.movementY !== my) { try { Object.defineProperty(ev, 'movementY', { value: my }); } catch {} }
          Win.dispatchEvent(ev);
        } catch {}
      }
    }
  }
  if (mc && !mcWorld) {
    // Minecraft menus use the pointer, not the keyboard. Drop letter, space and
    // arrow keys so a focused text box (for example the search box) does not
    // get "wasd" typed into it while the pointer moves. Escape still closes a
    // screen.
    for (const k of [...desired]) if (k !== 'Escape') desired.delete(k);
  }
  if (mc) {
    const point = mcButtonCenter();
    if (wantLeft !== mcMouse.left) {
      mcMouse.left = wantLeft;
      mcMouseEvent(wantLeft ? 'mousedown' : 'mouseup', 0, point.x, point.y);
    }
    if (wantRight !== mcMouse.right) {
      mcMouse.right = wantRight;
      mcMouseEvent(wantRight ? 'mousedown' : 'mouseup', 2, point.x, point.y);
    }
  }
  for (const k of desired) {
    if (!pressedKeys.has(k)) {
      pressedKeys.add(k);
      dispatchKeyEvent('keydown', k);
    }
  }
  for (const k of [...pressedKeys]) {
    if (!desired.has(k)) {
      pressedKeys.delete(k);
      dispatchKeyEvent('keyup', k);
    }
  }
  translatorRaf = requestAnimationFrame(translateGamepadFrame);
}
function startGamepadTranslator() {
  if (translatorRaf) return;
  pressedKeys.clear();
  mcCursor.init = false; mcMouse.left = false; mcMouse.right = false;
  mcHotbar.prev = false; mcHotbar.next = false; hideMcCursor();
  translatorRaf = requestAnimationFrame(translateGamepadFrame);
}
function stopGamepadTranslator() {
  if (translatorRaf) { cancelAnimationFrame(translatorRaf); translatorRaf = 0; }
  for (const k of [...pressedKeys]) dispatchKeyEvent('keyup', k);
  pressedKeys.clear();
  if (mcMouse.left) { mcMouse.left = false; const p = mcButtonCenter(); mcMouseEvent('mouseup', 0, p.x, p.y); }
  if (mcMouse.right) { mcMouse.right = false; const p = mcButtonCenter(); mcMouseEvent('mouseup', 2, p.x, p.y); }
  mcHotbar.prev = false; mcHotbar.next = false;
  hideMcCursor();
}
