// Browser-only adapter. Original MIT frontend by arisqz; see LICENSE.
// No native transport, executable launching, system services or remote APIs.
(() => {
  'use strict';
  const listeners=new Map(), storageKey='ps5-browser-port.v1';
  const emit=(name,value)=>{for(const cb of listeners.get(name)||[])cb(structuredClone(value));};
  const nativeKeys=new Set('folders emulators sgdbKey captureDir scanSteam scanEpic scanXbox scanUbisoft rescanOnStartup steamAutoUpdate steamOwned epicOwned autoUpdateCheck launchAtStartup overlay overlayHotkey pauseGames controllerPassthrough captureEnabled steamAchievements debugMode debugHud debugTrace themeMusic padRateUsb padRateBt hardwareAcceleration preferDirect onLaunch restoreOnExit'.split(' '));
  let settings={},games=[],defaults={},savedGames={},purchasedByProfile={},visualCatalog=[];
  const info={version:'2.0.0',platform:'PlayStation 5',electron:'CFI-1216A',chrome:navigator.userAgent.includes('Firefox/')?'Firefox':navigator.userAgent.match(/Chrom(?:e|ium)\/([\d.]+)/)?.[1]||'Browser',webview:'Browser',autostart:false,sgdb:false,sgdbKey:false,browser:true,systemSoftware:'25.02-11.40.00',model:'CFI-1216A',serial:'F2180D3K7B9X',mac:'D8:5D:4C:1A:7B:22'};
  const win=()=>({fullscreen:!!document.fullscreenElement,focused:!window.browserGameSession?.active&&document.hasFocus()});
  const imageData=value=>typeof value==='string'&&value.length<3*1024*1024&&/^data:image\/(png|jpeg|webp);base64,/.test(value);
  const artKinds=['hero','logo','capsule','banner','icon'];
  const browserGames=new Set(['browser-grand-theft-auto-v','browser-minecraft','browser-red-dead-redemption','browser-grand-theft-auto-vi']);
  // Built-in browser game: always present on Home and in the Game Library.
  const builtinGames=[{id:'browser-grand-theft-auto-v',name:'Grand Theft Auto V',source:'browser',platform:'ps5',category:'game',installed:true,addedAt:Date.UTC(2026,11,19),browserBuiltin:true,
    storeArt:{hero:'assets/library/browser-grand-theft-auto-v/hero.jpg',grid:'assets/library/browser-grand-theft-auto-v/cover-v4.jpg',logo:'assets/library/browser-grand-theft-auto-v/logo-v2.png'},
    meta:{title:'Grand Theft Auto V',developer:'Rockstar North',publisher:'Rockstar Games',released:'2013-09-17',description:'Michael, Franklin and Trevor pull heists and chase trouble across Los Santos and Blaine County. This browser version runs through FivePlay.'}},
    {id:'browser-minecraft',name:'Minecraft',source:'browser',platform:'ps5',category:'game',installed:true,addedAt:Date.UTC(2026,11,20),browserBuiltin:true,
    storeArt:{hero:'assets/library/browser-minecraft/hero-v2.jpg',grid:'assets/library/browser-minecraft/cover-v4.jpg',logo:'assets/library/browser-minecraft/logo-v2.png'},
    meta:{title:'Minecraft',developer:'Mojang Studios',publisher:'Mojang Studios',released:'2011-11-18',description:'Build, mine and explore a block world. This browser version is Minecraft Classic from Minecraft.net.'}},
    {id:'browser-red-dead-redemption',name:'Red Dead Redemption',source:'browser',platform:'ps5',category:'game',installed:true,addedAt:Date.UTC(2026,11,24),browserBuiltin:true,
    storeArt:{hero:'assets/library/browser-red-dead-redemption/hero.jpg',grid:'assets/library/browser-red-dead-redemption/cover.jpg',logo:'assets/library/browser-red-dead-redemption/logo.png'},
    meta:{title:'Red Dead Redemption',developer:'Rockstar San Diego',publisher:'Rockstar Games',released:'2010-05-18',description:'John Marston hunts his old gang across the American frontier in the last years of the Wild West. This browser version runs through PlayTab.'}},
    {id:'browser-grand-theft-auto-vi',name:'Grand Theft Auto VI',source:'browser',platform:'ps5',category:'game',installed:true,addedAt:Date.UTC(2026,11,25),browserBuiltin:true,
    storeArt:{hero:'assets/library/browser-grand-theft-auto-vi/hero.jpg',grid:'assets/library/browser-grand-theft-auto-vi/cover.jpg',logo:'assets/library/browser-grand-theft-auto-vi/logo.png'},
    meta:{title:'Grand Theft Auto VI',developer:'Fan demo (gta7)',publisher:'Not Rockstar Games',released:'2025-11-19',description:'A fan-made GTA-style open-world browser demo: drive, carjack and outrun the police in a neon city. It is not Rockstar\u2019s game.'}}];
  function builtinGamesForProfile(){return builtinGames.map(base=>{const game=structuredClone(base);for(const [key,value] of Object.entries(savedGames[base.id]||{}))if(key!=='removed'&&key!=='browserBuiltin'&&!(key in game&&['id','source','platform','browserBuiltin'].includes(key)))game[key]=structuredClone(value);game.storeArt=structuredClone(base.storeArt);return game;});}
  function localGamePatch(patch={}) {
    const result={};
    for(const key of ['favorite','hidden','removed'])if(typeof patch[key]==='boolean')result[key]=patch[key];
    if(typeof patch.name==='string'&&patch.name.trim())result.name=patch.name.trim().slice(0,160);
    if(['game','media'].includes(patch.category))result.category=patch.category;
    if(patch.browserArt&&typeof patch.browserArt==='object')result.browserArt=Object.fromEntries(Object.entries(patch.browserArt).filter(([key,value])=>artKinds.includes(key)&&imageData(value)));
    if(patch.storeArt&&typeof patch.storeArt==='object'){const art=Object.fromEntries(Object.entries(patch.storeArt).filter(([key,value])=>['hero','grid','logo'].includes(key)&&safeStoreImage(value)));if(Object.keys(art).length)result.storeArt={...result.storeArt,...art};}
    return result;
  }
  function notify(body,feature){emit('notify',{title:'Browser version',body,feature,icon:'info',kind:'system'});}
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify({settings,games:savedGames,purchasedByProfile}));}catch{notify('Browser storage is unavailable. Changes last for this visit.');}}
  function activeProfileKey(){return String(settings.profileId||'p1');}
  function normalizedArtName(value){return String(value||'').normalize('NFKC').replace(/[™®©℠]/g,'').replace(/[\u2018\u2019\u201A\u201B\u2032]/g,"'").normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/\b(ps4|ps5|playstation\s*[45]|standard|ultimate|deluxe|edition|complete|remastered|goty|game of the year)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
  function localGameArt(name){
    const key=normalizedArtName(name);
    const entries=visualCatalog.filter(entry=>entry.id?.startsWith('browser-')&&entry.art);
    let matches=entries.filter(item=>normalizedArtName(item.name)===key);
    if(matches.length===0) matches=entries.filter(item=>item.meta?.title&&normalizedArtName(item.meta.title)===key);
    if(matches.length===0){const compact=key.replace(/\s+/g,'');matches=entries.filter(item=>normalizedArtName(item.name).replace(/\s+/g,'')===compact);}
    if(matches.length===0){matches=entries.filter(item=>{const k=normalizedArtName(item.name);return k.includes(key)||key.includes(k);});}
    if(matches.length>1){const exact=entries.find(item=>String(item.name).trim().toLocaleLowerCase()===String(name).trim().toLocaleLowerCase());if(exact)matches=[exact];}
    if(matches.length>1){matches=[];}
    const entry=matches.length===1?matches[0]:null;
    if(!entry)return null;
    const dir=`assets/library/${encodeURIComponent(entry.id)}/`;
    const asset=file=>file?dir+file.split('/').map(encodeURIComponent).join('/'):null;
    return {hero:asset(entry.art.hero||entry.art.background||entry.art.library_hero||entry.art.header),logo:asset(entry.art.logo)};
  }
  function withMatchingArt(item){
    const game=structuredClone(item),art=localGameArt(game.name);
    if(art){game.storeArt={...(game.storeArt||{}),...(art.hero?{hero:art.hero}:{}),...(art.logo?{logo:art.logo}:{})};}
    return game;
  }
  function buildGames(){return [...builtinGamesForProfile(),...(purchasedByProfile[activeProfileKey()]||[]).map(withMatchingArt)];}
  function safeStoreImage(value){return typeof value==='string'&&(value.startsWith('https://image.api.playstation.com/')||/^(?:\/)?assets\/library\/[a-z0-9_-]+\/[a-z0-9._%/-]+$/i.test(value))?value:null;}
  function hashSeed(value){let hash=2166136261;for(const char of String(value||'')){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619);}return hash>>>0;}
  function estimatedInstallBytes(productId){return Math.round((45+hashSeed(productId)%156)*1024**3);}
  function simulatedInstallRate(){return 32*1024**2*18;}
  function storeDownloadState(){
    const now=Date.now(),owned=purchasedByProfile[activeProfileKey()]||[],items=[];let completed=false;
    for(const game of owned){
      const demo=game.installDemo;if(!demo||game.installed||!demo.startedAt)continue;
      const total=Number(demo.sizeBytes)||Number(game.installSizeBytes)||estimatedInstallBytes(game.storeProductId);
      const speed=simulatedInstallRate();
      const done=Math.min(total,Math.floor(Math.max(0,now-demo.startedAt)*speed/1000));
      if(done>=total){game.installed=true;demo.completedAt=now;completed=true;emit('notify',{title:'Install complete',body:`${game.name} is ready in this local interface simulation. Nothing was downloaded or saved.`,icon:'check',kind:'downloads'});continue;}
      items.push({appid:game.id,gameId:game.id,name:game.name,source:'playstation',status:'downloading',phase:'simulated',install:true,simulated:true,done,total,speed,eta:(total-done)/speed,started:demo.startedAt});
    }
    if(completed){games=buildGames();persist();emit('library:changed',games);}
    return {items,available:true};
  }
  function unavailable(method){const error=new Error('This feature requires the Windows launcher and is unavailable in this browser.');error.name='BrowserUnsupportedError';error.feature=method;notify(error.message,method);throw error;}
  function offline(){throw new Error('Live services are disabled in this local browser version.');}
  const ready=Promise.all([fetch('browser-defaults.json').then(r=>r.json()),fetch('browser-catalog.json').then(r=>r.json()).catch(()=>[])]).then(([d,catalog])=>{
    defaults=d;visualCatalog=Array.isArray(catalog)?catalog:[];let stored={};try{stored=JSON.parse(localStorage.getItem(storageKey)||'{}');}catch{}
    // Upgrade the former default once, without resetting other preferences.
    // A later explicit choice of 12 remains available after this migration.
    const homeMigration=storageKey+'.home-count-30.v1';let homeMigrated=false;
    try{homeMigrated=localStorage.getItem(homeMigration)==='1';}catch{}
    if(!homeMigrated){
      const legacyTwelve=stored.settings?.homeCount===12;
      if(legacyTwelve)stored.settings.homeCount=30;
      try{if(legacyTwelve)localStorage.setItem(storageKey,JSON.stringify(stored));localStorage.setItem(homeMigration,'1');}catch{}
    }
    // Show every entry in the expanded public catalog on Home by default.
    const expandedHomeKey=storageKey+'.home-count-64.v1';let expandedHomeMigrated=false;
    try{expandedHomeMigrated=localStorage.getItem(expandedHomeKey)==='1';}catch{}
    if(!expandedHomeMigrated){
      if(stored.settings?.homeCount===30||stored.settings?.homeCount===40)stored.settings.homeCount=64;
      try{localStorage.setItem(storageKey,JSON.stringify(stored));localStorage.setItem(expandedHomeKey,'1');}catch{}
    }
    settings={...d,fullscreen:!!document.fullscreenElement};
    for(const [key,value] of Object.entries(stored.settings||{}))if(Object.hasOwn(d,key)&&!nativeKeys.has(key)&&(typeof value===typeof d[key]||(d[key]===null&&typeof value==='string')))settings[key]=value;
    settings.fullscreen=!!document.fullscreenElement;
    // The starter library was prefilled with demo titles. Reset it once so
    // every profile starts empty and only gains games through local checkout.
    const emptyLibraryKey=storageKey+'.empty-library.v1';let emptyLibraryMigrated=false;
    try{emptyLibraryMigrated=localStorage.getItem(emptyLibraryKey)==='1';}catch{}
    if(!emptyLibraryMigrated){
      savedGames={};purchasedByProfile={};
      try{localStorage.setItem(storageKey,JSON.stringify({settings:stored.settings||{},games:{},purchasedByProfile:{}}));localStorage.setItem(emptyLibraryKey,'1');}catch{}
    }else{
      savedGames=stored.games||{};
      purchasedByProfile=stored.purchasedByProfile||{};
    }
    games=buildGames();
  });
  const api={
    on(name,cb){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(cb);return()=>listeners.get(name).delete(cb);},
    pathForFile(){return null;},
    async getState(){await ready;return structuredClone({settings,games,info,running:[],window:win()});},
    async getInfo(){return {...info};},
    async setSettings(patch){await ready;const priorProfile=activeProfileKey();let refused=false;for(const [key,value] of Object.entries(patch||{})){
      if(nativeKeys.has(key)){if(JSON.stringify(value)!==JSON.stringify(defaults[key]))refused=true;continue;}
      if(!Object.hasOwn(defaults,key)&&!['introSeen','notesSeen','setupStep','setupStepDone'].includes(key))continue;
      if(key==='avatarImage'&&value!==null&&!/^data:image\/(png|jpeg|webp);base64,/.test(value))continue;
      if(key==='profiles'){
        if(!Array.isArray(value))continue;
        settings.profiles=value.slice(0,16).map(p=>({id:String(p.id).slice(0,100),name:String(p.name||'Player').slice(0,60),avatar:Number(p.avatar)||0,image:typeof p.image==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(p.image)?p.image:null}));
      }else if (key==='fullscreen') {
        try { if(value&&!document.fullscreenElement) await document.documentElement.requestFullscreen(); else if(!value&&document.fullscreenElement) await document.exitFullscreen(); } catch { notify('Use the browser fullscreen command to enter fullscreen.'); }
        settings.fullscreen=!!document.fullscreenElement;
        emit('window:state',win());
      }else if (key==='uiScale') settings[key]=Math.max(75,Math.min(150,Number(value)||100));
      else settings[key]=value;
    }if(activeProfileKey()!==priorProfile){games=buildGames();emit('library:changed',games);storeDownloadState().then(downloads=>emit('downloads:state',downloads)).catch(()=>{});}persist();emit('settings:changed',settings);if(refused)notify('This Windows setting is unavailable in the browser.');return structuredClone(settings);},
    async purchasePSStoreGame(product){
      await ready;
      const productId=String(product?.id||'').trim();
      const name=String(product?.name||'').trim().slice(0,160);
      if(!productId||!name)throw new Error('This PlayStation Store product cannot be added to Home.');
      const id='psstore-'+productId.replace(/[^a-z0-9_-]/gi,'_').slice(0,100);
      const profile=activeProfileKey();
      const owned=purchasedByProfile[profile]||(purchasedByProfile[profile]=[]);
      const existing=owned.find(item=>item.id===id);
      if(existing)return {game:withMatchingArt(existing),alreadyOwned:true};
      const addedAt=Math.max(Date.now(),owned.reduce((latest,item)=>Math.max(latest,Number(item.addedAt)||0),0)+1);
      const game={
        id,name,source:'playstation',platform:product.platforms?.includes('PS4')&&!product.platforms?.includes('PS5')?'ps4':'ps5',
        category:'game',installed:false,addedAt,storeProductId:productId,
        installSizeBytes:Number(product.installSizeBytes)||estimatedInstallBytes(productId),installSizeIsEstimate:!Number(product.installSizeBytes),installDemo:null,
        storePrice:{basePrice:String(product.price?.basePrice||''),discountedPrice:String(product.price?.discountedPrice||''),discountText:String(product.price?.discountText||''),isFree:!!product.price?.isFree,currency:String(product.currency||'TRY')},
        storeArt:{hero:safeStoreImage(product.art?.hero),grid:safeStoreImage(product.art?.cover||product.art?.hero),logo:safeStoreImage(product.art?.logo)},
        meta:{title:name,developer:'',publisher:'PlayStation Store',description:''},catalogSnapshot:true,
      };
      owned.push(game);
      games=buildGames();
      persist();emit('library:changed',games);
      return {game:withMatchingArt(game),alreadyOwned:false};
    },
    async installPSStoreGame(id){
      await ready;
      const owned=purchasedByProfile[activeProfileKey()]||[];
      const game=owned.find(item=>item.id===id&&item.source==='playstation');
      if(!game)throw new Error('Buy this game from the local Store before installing it.');
      if(game.installed)return {game:structuredClone(game),alreadyInstalled:true};
      const sizeBytes=Number(game.installSizeBytes)||estimatedInstallBytes(game.storeProductId);
      game.installDemo={startedAt:game.installDemo?.startedAt||Date.now(),sizeBytes};persist();
      const downloads=storeDownloadState();emit('downloads:state',downloads);
      return {game:structuredClone(game),alreadyInstalled:false};
    },
    async updateGame(id,patch){await ready;const g=games.find(g=>g.id===id);if(!g)return null;const clean=localGamePatch(patch);if(!Object.keys(clean).length)return unavailable('native game settings');Object.assign(g,clean);if(g.source==='playstation'){const owned=purchasedByProfile[activeProfileKey()]||[];const at=owned.findIndex(item=>item.id===id);if(at>=0)owned[at]=structuredClone(g);}else savedGames[id]={...savedGames[id],...clean};persist();emit('library:changed',games);return structuredClone(g);},
    async removeGame(id){await ready;if(builtinGames.some(b=>b.id===id))return false;const game=games.find(g=>g.id===id);if(game?.source==='playstation'){purchasedByProfile[activeProfileKey()]=(purchasedByProfile[activeProfileKey()]||[]).filter(item=>item.id!==id);}else savedGames[id]={...savedGames[id],removed:true};games=buildGames();persist();emit('library:changed',games);emit('downloads:state',storeDownloadState());return true;},
    async customArt(id,kind,image){if(!artKinds.includes(kind)||!imageData(image))throw new Error('Choose a PNG, JPEG or WebP image smaller than 2 MB.');await ready;const g=games.find(g=>g.id===id);if(!g)return null;return api.updateGame(id,{browserArt:{...g.browserArt,[kind]:image}});},
    async gamesRunning(){return window.browserGameSession?.running()||[];},
    async launch(id){
      if(!browserGames.has(id))return unavailable('launch');const host=await import('./browser-games.js');return host.launchBrowserGame(id,emit);},
    async continueGame(id){if(!browserGames.has(id))return unavailable('continueGame');const host=await import('./browser-games.js');return host.resumeBrowserGame(id);},
    async closeGame(id){if(!browserGames.has(id))return unavailable('closeGame');const host=await import('./browser-games.js');return host.closeBrowserGame(id);},
    async gameFrame(id){if(browserGames.has(id))return null;return unavailable('gameFrame');},
    async media(){return {active:false,sessions:[],available:false};},async mediaPlaying(){return false;},
    // The browser copy cannot read the PC's sound, display or Bluetooth
    // hardware, so it shows a PS5-style set of devices and keeps the values
    // in the local settings. Nothing on the computer is changed.
    async getVolume(){await ready;return {volume:Number(settings.simVolume??60),muted:!!settings.simMuted,available:true};},
    async setVolume(value){await ready;settings.simVolume=Math.max(0,Math.min(100,Math.round(Number(value)||0)));if(settings.simVolume>0)settings.simMuted=false;persist();emit('volume',{volume:settings.simVolume,muted:settings.simMuted});return true;},
    async setMute(value){await ready;settings.simMuted=!!value;persist();emit('volume',{volume:settings.simVolume,muted:settings.simMuted});return true;},
    async audioOutputs(){await ready;return [
      {id:'hdmi',name:'TV',desc:'HDMI Output',adapter:'PlayStation 5',default:settings.simOutput==='hdmi'},
      {id:'headphones',name:'Headphones',desc:'DualSense Headset',adapter:'Wireless Controller',default:settings.simOutput==='headphones'},
      {id:'speakers',name:'Speakers',desc:'Display Speakers',adapter:'Sony BRAVIA',default:settings.simOutput==='speakers'},
    ];},
    async setAudioOutput(id){await ready;settings.simOutput=String(id);persist();emit('outputs',await api.audioOutputs());return true;},
    async audioInputs(){await ready;return [
      {id:'dualsense',name:'DualSense Microphone',desc:'Wireless Controller',adapter:'PlayStation 5',default:settings.simInput==='dualsense'},
      {id:'headset',name:'Headset Microphone',desc:'PULSE 3D',adapter:'Wireless Headset',default:settings.simInput==='headset'},
    ];},
    async setAudioInput(id){await ready;settings.simInput=String(id);persist();emit('inputs',await api.audioInputs());return true;},
    async getBrightness(){await ready;return [{name:'Sony BRAVIA 4K',percent:Number(settings.simBrightness??80),method:'DDC/CI'}];},
    async setBrightness(value){await ready;settings.simBrightness=Math.max(0,Math.min(100,Math.round(Number(value)||0)));persist();emit('brightness',await api.getBrightness());return true;},
    async getHdr(){await ready;return [{name:'Sony BRAVIA 4K',supported:true,on:!!settings.simHdr}];},
    async setHdr(on){await ready;settings.simHdr=!!on;persist();emit('hdr',await api.getHdr());return true;},
    async getNightLight(){await ready;return {available:true,on:!!settings.simNightLight};},
    async setNightLight(on){await ready;settings.simNightLight=!!on;persist();emit('nightlight',{available:true,on:settings.simNightLight});return true;},
    async btState(){await ready;const on=!!settings.simBtOn,dev=settings.simBtDevices||{};return {available:true,on,devices:[
      {id:'dualsense',name:'DualSense Wireless Controller',address:'A0:AB:51:1F:2C:7E',kind:'gamepad',connected:on&&!!dev.dualsense,paired:true},
      {id:'pulse3d',name:'PULSE 3D Wireless Headset',address:'00:1B:DC:0F:3A:11',kind:'audio',connected:on&&!!dev.pulse3d,paired:true},
    ]};},
    async btRadio(on){await ready;settings.simBtOn=!!on;persist();emit('bluetooth',await api.btState());return 'Allowed';},
    async btConnect(address,connect){await ready;settings.simBtDevices={...(settings.simBtDevices||{}),[address]:!!connect};persist();emit('bluetooth',await api.btState());return true;},
    async btUnpair(id){await ready;settings.simBtDevices={...(settings.simBtDevices||{}),[id]:false};persist();emit('bluetooth',await api.btState());return 'Unpaired';},
    async btScan(action){await ready;if(action==='start'){settings.simBtScanning=true;persist();return {scanning:true,devices:[]};}if(action==='stop'){settings.simBtScanning=false;persist();return {scanning:false,devices:[]};}return {scanning:!!settings.simBtScanning,devices:settings.simBtScanning?[{id:'edge',name:'DualSense Edge Wireless Controller',address:'3C:CD:5D:8A:44:02',kind:'gamepad'}]:[]};},
    async btPair(id){await ready;settings.simBtDevices={...(settings.simBtDevices||{}),[id]:true};settings.simBtScanning=false;persist();emit('bluetooth',await api.btState());return 'Paired';},
    async dualsenseInfo(){await ready;return [{index:0,model:'dualsense',connection:'wireless',battery:78,power:'discharging',rate:250,mac:'A0:AB:51:1F:2C:7E',headphones:false,mic:true,micMuted:false,usbData:false,usbPower:false,firmware:{version:'0304',update:'0304',generation:1,revision:'CFI-ZCT1W',buildDate:'2024-11-08',buildTime:'14:22',sbl:'1.7.1',dsp:'2.1.0',mcu:'1.4.2'}}];},
    async passthroughStatus(){return {available:false,enabled:false,active:false};},async padFallback(){return false;},
    async padHaptic(effect){const pad=[...(navigator.getGamepads?.()||[])].find(p=>p?.vibrationActuator);if(pad)try{return await pad.vibrationActuator.playEffect('dual-rumble',{duration:100,strongMagnitude:.2,weakMagnitude:.1,...effect});}catch{}return false;},
    async captureState(){return {available:false,enabled:false,recording:false,error:'Windows capture is unavailable in the browser.'};},async captureEncoders(){return {available:false,encoders:[],settings:{}};},async captureList(){return [];},async captureLast(){return null;},
    async downloadsState(){await ready;return storeDownloadState();},async storageInfo(){return {drives:[],games:[],available:false};},
    async soundPacks(){return [];},async browseSoundPacks(){return {items:[],total:0,available:false};},async achievements(){return null;},
    async discordState(){return {status:'disconnected',configured:false,available:false,user:null,conversations:[],error:'Desktop Discord integration is unavailable in the browser.'};},
    async steamFriends(){return {status:'unconfigured',available:false,friends:[],online:0,error:'Desktop Steam integration is unavailable in the browser.'};},
    async updateState(){return {status:'error',error:'Executable updates are unavailable in the browser.'};},async ytdlpState(){return {installed:false,available:false};},
    async themeFetchState(){return {running:false,done:0,total:0};},async themeCacheSize(){return 0;},async themeAudio(){return null;},async themeCandidates(){return [];},async themeFind(){return null;},async themeTrackAudio(){return null;},
    async cacheSize(){return 0;},async emulatorsInfo(){return {switch:null,switch2:null};},async emulatorsPads(){return [];},async getGpuPreference(){return {available:false,supported:false,preference:'auto'};},
    async fsPlaces(){return [];},async fsList(){return {path:'',parent:null,entries:[],error:'Windows folders are unavailable in this browser.'};},async fsIcon(){return null;},async fsKind(){return null;},
    async storeFeatured(){return offline();},async storeQuery(){return offline();},async storeItems(){return offline();},async storeSearch(){return offline();},async storeTags(){return [];},async storeApp(){return offline();},async searchSteam(){return [];},async sgdbSearch(){return [];},async sgdbList(){return [];},
    async clipboardText(){return navigator.clipboard.readText();},
    async windowAction(action){if(['toggleFullscreen','fullscreen'].includes(action)){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{notify('Use the browser fullscreen command to enter fullscreen.');}emit('window:state',win());return win();}return unavailable(action);},
    async pickProfileImage(){
      return new Promise(resolve=>{
        const el=document.createElement('input');
        el.type='file';el.accept='image/png,image/jpeg,image/webp';el.hidden=true;
        let cancelTimer;
        const finish=value=>{clearTimeout(cancelTimer);el.remove();resolve(value);};
        // Gecko may deliver cancel immediately before the chooser's change.
        el.oncancel=()=>{cancelTimer=setTimeout(()=>finish(null),250);};
        el.onchange=async()=>{
          clearTimeout(cancelTimer);
          try {
            const f=el.files[0];
            if(!f||f.size>2*1024*1024)return finish(null);
            const bytes=new Uint8Array(await f.arrayBuffer());
            const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
            const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
            const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
            const type=png?'image/png':jpeg?'image/jpeg':webp?'image/webp':null;
            if(!type)return finish(null);
            const reader=new FileReader();
            reader.onload=()=>finish(reader.result);reader.onerror=()=>finish(null);
            reader.readAsDataURL(new Blob([bytes],{type}));
          }catch{finish(null);}
        };
        // Firefox requires the chooser input to remain connected while open.
        document.body.append(el);el.click();
      });
    },
    async removeProfileImage(){return true;},async launcherDrawn(){},async overlayClosed(){},async overlayCovered(){},async overlayLeft(){},async launchCancel(){const host=await import('./browser-games.js');host.cancelBrowserGame?.();},async perfHitch(){},async debugRecord(){},async sysAvailable(){return false;},
    async captureDir(){return '';},
  };
  setInterval(()=>ready.then(()=>{
    const owned=purchasedByProfile[activeProfileKey()]||[];
    if(owned.some(game=>game.installDemo&&!game.installed))emit('downloads:state',storeDownloadState());
  }).catch(()=>{}),350);
  const blocked='setGpuPreference scan refreshAll addFolder removeFolder addFiles importPaths restoreExcluded resetLibrary refreshArt setMatch themeClearCache themeFetchAll themeStopFetch ytdlpInstall ytdlpRemove sgdbApply gameLocation launch closeGame continueGame overlayNavigate gameFrame overlayToggle popupInGame storageDelete downloadsUpdate downloadsInstall downloadsInstallInfo downloadsOpenSteam downloadsOpenEpic captureAction captureDelete captureFavorite capturePickDir captureOpen downloadSoundPack removeSoundPack installSoundPack updateCheck updateDownload updateInstall steamFriendsSetKey steamFriendsForget steamFriendsOpen discordSetup discordConnect discordDisconnect discordForget discordCmd discordGuilds discordVoiceChannels discordDirectChats discordOpenChat discordCloseChat discordOpenInDiscord mediaCommand setVolume setMute setAudioOutput setAudioInput setBrightness setNightLight setHdr btRadio btConnect btPair btUnpair btScan dataDir fsMkdir fsShowInExplorer fsOpen emulatorsSet emulatorsRemove openExternal power debugReport debugState debugOpenFolder';
  for(const method of blocked.split(' '))if(!Object.hasOwn(api,method))api[method]=async()=>unavailable(method);
  window.api=Object.freeze(api);
  window.browserCapabilities=Object.freeze({native:false,blockedSetting:key=>nativeKeys.has(key),unsupported:()=>unavailable('interface')});
  window.appUrl=url=>typeof url==='string'&&url.startsWith('app://art/')?url.replace('app://art/','assets/library/'):url;
  // GitHub Pages can serve only static files: no Node API routes or proxy mirrors.
  window.browserStaticHost=/\.github\.io$/i.test(location.hostname)||location.protocol==='file:';
  // Legacy call sites lacking a catch still show the original notification UI.
  // All other rejected promises remain visible for diagnosis.
  window.addEventListener('unhandledrejection',event=>{if(event.reason?.name==='BrowserUnsupportedError')event.preventDefault();});
  for(const type of ['focus','blur','fullscreenchange'])window.addEventListener(type,()=>{settings.fullscreen=!!document.fullscreenElement;emit('window:state',win());if(type==='fullscreenchange')emit('settings:changed',settings);});
  window.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();if(!e.repeat)api.windowAction('toggleFullscreen');}},true);
})();
