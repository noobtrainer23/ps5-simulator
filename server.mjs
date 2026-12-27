import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import zlib from 'node:zlib';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || process.env.GAMESIMU_PORT || 4173);
const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const psStoreCache = new Map();
const psStorePending = new Map();
const psArtCache = new Map();
let psArtCacheBytes = 0;
const psGameArtCache = new Map();
const psGameArtPending = new Map();
const psStoreShowcaseCache = new Map();
const oldDemoRoot = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'Gamesimu', 'SimulatedInstalls');
const psStoreCategories = { latest: '4cbf39e2-5749-4970-ba81-93a489e4570c', deals: '3f772501-f6f8-49b7-abac-874a88ca4897' };
const psStoreQueryHash = '4ce7d410a4db2c8b635a48c1dcec375906ff63b19dadd87e073f8fd0c0481d35';
const mime = new Map([
  ['.html','text/html; charset=utf-8'],['.css','text/css; charset=utf-8'],['.js','text/javascript; charset=utf-8'],['.mjs','text/javascript; charset=utf-8'],['.json','application/json; charset=utf-8'],['.webmanifest','application/manifest+json; charset=utf-8'],['.svg','image/svg+xml'],['.png','image/png'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.webp','image/webp'],['.ico','image/x-icon'],['.woff','font/woff'],['.woff2','font/woff2'],['.ttf','font/ttf'],['.otf','font/otf'],['.wav','audio/wav'],['.mp3','audio/mpeg'],['.ogg','audio/ogg']
]);

// Proxy for the PS3 interface's embedded game (ps2.playtab.fun). The game host
// only serves its files when the request carries a Referer from its own origin,
// and it blocks framing via CSP frame-ancestors; this proxy strips those and
// forwards the Referer so the game runs inside the PS3 XMB iframe.
function proxyPs2(req, res) {
  const u = new URL(req.url, 'http://localhost');
  const pathname = u.pathname.replace(/^\/proxy\/ps2/, '') || '/';
  const targetPath = pathname;
  const options = {
    hostname: 'ps2.playtab.fun',
    port: 443,
    path: targetPath + u.search,
    method: req.method,
    headers: Object.assign({}, req.headers, { host: 'ps2.playtab.fun' }),
  };
  delete options.headers['connection'];
  options.headers['referer'] = 'https://ps2.playtab.fun/gtfor/';
  options.headers['origin'] = 'https://ps2.playtab.fun';
  const proxyReq = https.request(options, (proxyRes) => {
    const headers = Object.assign({}, proxyRes.headers);
    if (headers.location) {
      try {
        const loc = new URL(headers.location, 'https://ps2.playtab.fun');
        if (loc.hostname === 'ps2.playtab.fun') headers.location = '/proxy/ps2' + loc.pathname + loc.search;
      } catch (e) {}
    }
    headers['cross-origin-resource-policy'] = 'cross-origin';
    headers['cross-origin-opener-policy'] = 'same-origin';
    headers['cross-origin-embedder-policy'] = 'require-corp';
    delete headers['content-security-policy'];
    delete headers['content-security-policy-report-only'];
    delete headers['x-frame-options'];
    delete headers['document-isolation-policy'];
    res.writeHead(proxyRes.statusCode || 200, headers);
    proxyRes.pipe(res);
  });
  proxyReq.on('error', (e) => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Proxy error: ' + e.message);
  });
  req.pipe(proxyReq);
}

// Same-port mirror for the built-in GTA V page, reachable as fiveplay.localhost.
// It keeps FivePlay's cross-origin isolation headers, drops its toolbar and logo
// from the game page, and removes the ad scripts before the page runs.
function proxyFivePlay(req, res) {
  const dest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  const accept = String(req.headers.accept || '').toLowerCase();
  const wantsHtml = req.method === 'GET' && accept.includes('text/html') && ['', 'document', 'iframe', 'frame', 'embed', 'object'].includes(dest);
  const target = new URL(req.url, 'https://v2.fiveplay.lol');
  const headers = { ...req.headers, host: 'v2.fiveplay.lol', origin: 'https://v2.fiveplay.lol', referer: 'https://v2.fiveplay.lol/' };
  for (const key of ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'upgrade']) delete headers[key];
  if (wantsHtml) {
    headers['accept-encoding'] = 'identity';
    delete headers['if-none-match'];
    delete headers['if-modified-since'];
  }
  const proxyReq = https.request({ hostname: 'v2.fiveplay.lol', port: 443, path: target.pathname + target.search, method: req.method, headers }, (proxyRes) => {
    const responseHeaders = { ...proxyRes.headers };
    for (const key of ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']) delete responseHeaders[key];
    if (responseHeaders.location) {
      try {
        const loc = new URL(responseHeaders.location, 'https://v2.fiveplay.lol');
        if (['v2.fiveplay.lol', 'fiveplay.lol', 'www.fiveplay.lol'].includes(loc.hostname)) responseHeaders.location = `http://${req.headers.host}${loc.pathname}${loc.search}${loc.hash}`;
      } catch {}
    }
    if (Array.isArray(responseHeaders['set-cookie'])) responseHeaders['set-cookie'] = responseHeaders['set-cookie'].map(cookie => cookie.replace(/;\s*Domain=[^;]+/gi, ''));
    if (wantsHtml && String(responseHeaders['content-type'] || '').toLowerCase().includes('text/html')) {
      const chunks = [];
      proxyRes.on('data', chunk => chunks.push(chunk));
      proxyRes.on('end', () => {
        try {
          let body = Buffer.concat(chunks);
          const encoding = String(responseHeaders['content-encoding'] || '').toLowerCase();
          if (encoding === 'br') body = zlib.brotliDecompressSync(body);
          else if (encoding === 'gzip' || encoding === 'x-gzip') body = zlib.gunzipSync(body);
          else if (encoding === 'deflate') body = zlib.inflateSync(body);
          let html = body.toString('utf8');
          html = html.replace(/<script[^>]+src="https:\/\/(?:quge5|alwingulla)\.com[^"]*"[^>]*><\/script>/gi, '');
          // Tell the PS5 host how the GTA V page is loading: the Rockstar intro video,
          // the loading screen (where its logo tile sits), or the game itself (tile leaves).
          const stage = '<script>(function(){var seen=false,last="",timer=setInterval(check,250);function send(state){if(state===last)return;last=state;try{parent.postMessage({source:"gtav-iframe",type:state},"*")}catch(e){}if(state==="ready")clearInterval(timer);}function check(){var l=document.getElementById("loading");if(!l){if(seen)send("ready");return;}seen=true;send(l.classList.contains("done")?"ready":document.getElementById("loading-intro")?"intro":"title");}addEventListener("DOMContentLoaded",check);addEventListener("load",check);check()})();</script>';
          html = html.replace(/<\/head>/i, '<style id="ps5-host-inject">#game-page-actions,#ls-logo{display:none!important}</style>' + stage + "<script>(function(){if(window.__gamesimuGamepad)return;window.__gamesimuGamepad=true;var pressed=new Set();var keyName={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',Space:' ',Escape:'Escape',ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight',KeyE:'e',KeyF:'f',ShiftLeft:'Shift',Tab:'Tab'};var keyCode={KeyW:87,KeyA:65,KeyS:83,KeyD:68,Space:32,Escape:27,ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39,KeyE:69,KeyF:70,ShiftLeft:16,Tab:9};function dispatch(type,code){var key=keyName[code]||code;var kc=keyCode[code]||0;try{window.dispatchEvent(new KeyboardEvent(type,{key:key,code:code,keyCode:kc,which:kc,bubbles:true,cancelable:true}));}catch(e){}try{document.dispatchEvent(new KeyboardEvent(type,{key:key,code:code,keyCode:kc,which:kc,bubbles:true,cancelable:true}));}catch(e){}}window.addEventListener('message',function(e){var d=e.data;if(!d||d.source!=='gamesimu-gamepad')return;if(d.type==='mousemove'){try{window.dispatchEvent(new MouseEvent('mousemove',{movementX:d.movementX||0,movementY:d.movementY||0,bubbles:true,cancelable:true}));}catch(e){}return;}if(d.type==='keydown'||d.type==='keyup'){if(d.type==='keydown'){if(!pressed.has(d.code)){pressed.add(d.code);dispatch('keydown',d.code);}}else{if(pressed.has(d.code)){pressed.delete(d.code);dispatch('keyup',d.code);}}}});})();</script>" + '</head>');
          const out = Buffer.from(html, 'utf8');
          delete responseHeaders['content-length']; delete responseHeaders['content-encoding']; delete responseHeaders.etag; delete responseHeaders['last-modified'];
          responseHeaders['cache-control'] = 'no-store';
          res.writeHead(proxyRes.statusCode || 200, responseHeaders);
          res.end(req.method === 'HEAD' ? undefined : out);
        } catch (error) {
          if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Proxy error: ' + error.message);
        }
      });
      return;
    }
    res.writeHead(proxyRes.statusCode || 200, responseHeaders);
    proxyRes.pipe(res);
  });
  proxyReq.on('error', (error) => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Proxy error: ' + error.message);
  });
  req.pipe(proxyReq);
}

// Remove only placeholder files created by the previous demo installer.
// The current install animation never writes game files or reserves space.
async function removeOldDemoPlaceholders() {
  try {
    const entries = await fs.promises.readdir(oldDemoRoot, { withFileTypes: true });
    await Promise.all(entries.filter(entry => entry.isFile() && /^psstore-[a-z0-9_-]{1,100}\.(?:placeholder(?:\.partial)?|json)$/i.test(entry.name))
      .map(entry => fs.promises.rm(path.join(oldDemoRoot, entry.name), { force: true })));
    try { if (!(await fs.promises.readdir(oldDemoRoot)).length) await fs.promises.rmdir(oldDemoRoot); } catch {}
  } catch (error) { if (error.code !== 'ENOENT') console.warn(`Could not clean old demo placeholders: ${error.message}`); }
}

async function getPsStoreFeed(locale, feedType = 'latest', force = false, platform = 'ps5') {
  const cacheKey = `${locale}:${feedType}:${platform}`;
  const cached = psStoreCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.time < 5 * 60 * 1000) return cached.value;
  if (psStorePending.has(cacheKey)) return psStorePending.get(cacheKey);
  const request = fetchPsStoreFeed(locale, feedType, cacheKey, platform);
  psStorePending.set(cacheKey, request);
  try { return await request; }
  finally { if (psStorePending.get(cacheKey) === request) psStorePending.delete(cacheKey); }
}

async function fetchPsStoreFeed(locale, feedType, cacheKey, platform = 'ps5') {
  const category = psStoreCategories[feedType] || psStoreCategories.latest;
  const variables = { id: category, pageArgs: { size: 100, offset: 0 }, sortBy: feedType === 'latest' ? { name: 'productReleaseDate', isAscending: false } : null, filterBy: [], facetOptions: [] };
  const extensions = { persistedQuery: { version: 1, sha256Hash: psStoreQueryHash } };
  const url = new URL('https://web.np.playstation.com/api/graphql/v1/op');
  url.searchParams.set('operationName', 'categoryGridRetrieve');
  url.searchParams.set('variables', JSON.stringify(variables));
  url.searchParams.set('extensions', JSON.stringify(extensions));
  const response = await fetch(url, { headers: {
    accept: 'application/json',
    'apollo-require-preflight': 'true',
    'x-psn-store-locale-override': locale,
    origin: 'https://store.playstation.com',
    referer: `https://store.playstation.com/${locale}/`,
  }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`PlayStation Store returned HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.errors?.length) throw new Error(payload.errors[0].message || 'PlayStation Store query failed');
  const grid = payload.data?.categoryGridRetrieve;
  if (!grid || !Array.isArray(grid.products)) throw new Error('PlayStation Store response did not include products');
  const products = grid.products.filter(p => {
    if (!p.platforms?.includes(platform === 'ps4' ? 'PS4' : 'PS5')) return false;
    const classification = `${p.localizedStoreDisplayClassification || ''} ${p.storeDisplayClassification || ''}`;
    return /tam sürüm oyun|full game/i.test(classification);
  }).map(p => {
    const media = Array.isArray(p.media) ? p.media : [];
    const image = role => media.find(x => x.role === role)?.url || null;
    const productId = String(p.id || '');
    return {
      id: productId,
      name: p.name || 'Untitled game',
      platforms: p.platforms || [],
      classification: p.localizedStoreDisplayClassification || p.storeDisplayClassification || '',
      releaseDate: p.releaseDate || null,
      price: p.price || null,
      art: {
        cover: image('EDITION_KEY_ART') || image('GAMEHUB_COVER_ART') || image('PORTRAIT_BANNER'),
        hero: image('SIXTEEN_BY_NINE_BANNER') || image('FOUR_BY_THREE_BANNER') || image('GAMEHUB_COVER_ART'),
        logo: image('LOGO'),
      },
      url: productId ? `https://store.playstation.com/${locale}/product/${encodeURIComponent(productId)}` : `https://store.playstation.com/${locale}/pages/latest`,
    };
  });
  const source = feedType === 'deals' ? `https://store.playstation.com/${locale}/category/${category}/1` : `https://store.playstation.com/${locale}/pages/latest`;
  const value = { locale, feedType, currency: locale === 'tr-tr' ? 'TRY' : locale === 'en-gb' ? 'GBP' : 'USD', updatedAt: new Date().toISOString(), reportingName: grid.reportingName || (feedType === 'deals' ? 'PlayStation Store deals' : platform === 'ps4' ? 'Latest PS4 games' : 'Latest PS5 games'), products, source };
  psStoreCache.set(cacheKey, { time: Date.now(), value });
  return value;
}

async function getShowcaseCatalog(platform = 'ps5') {
  const cachedCatalog = psStoreShowcaseCache.get(platform);
  if (cachedCatalog && Date.now() - cachedCatalog.time < 5 * 60 * 1000) return cachedCatalog.value;
  let sourceRows = [];
  try { sourceRows = JSON.parse(await fs.promises.readFile(path.join(root, 'data', 'ps5-catalog.json'), 'utf8')); } catch { sourceRows = []; }
  let localEntries = [];
  try { localEntries = JSON.parse(await fs.promises.readFile(path.join(root, 'browser-catalog.json'), 'utf8')); } catch { localEntries = []; }
  const normalizeTitle = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/\b(ps4|ps5|standard|ultimate|deluxe|edition|complete|remastered)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const localArt = new Map(localEntries.filter(entry => entry.id?.startsWith('browser-')).map(entry => {
    const dir = `/assets/library/${encodeURIComponent(entry.id)}/`;
    const get = file => file ? `${dir}${file.split('/').map(encodeURIComponent).join('/')}` : null;
    return [normalizeTitle(entry.name), { hero: get(entry.art?.hero || entry.art?.background || entry.art?.library_hero || entry.art?.header), logo: get(entry.art?.logo) }];
  }));
  const localArtEntries = [...localArt.entries()].sort((a, b) => b[0].length - a[0].length);
  const products = sourceRows.flatMap(row => {
    if (!Array.isArray(row) || row.length < 2) return [];
    const [title, item] = row;
    const wantPlatform = platform === 'ps4' ? 'PS4' : 'PS5';
    if (!item || !item.platforms?.includes(wantPlatform) || !item.uuid || !item.image) return [];
    const name = item.name || title;
    const key = normalizeTitle(name);
    const local = localArt.get(key) || localArtEntries.find(([candidate]) => candidate.length > 10 && (key.startsWith(candidate) || candidate.startsWith(key)))?.[1];
    return [{ id: `${platform}-${item.uuid}`, name, platforms: item.platforms, classification: `${wantPlatform} · ${item.rating || 'Catalog listing'} · snapshot`, price: null, catalogEntry: true, art: { cover: item.image, hero: local?.hero || item.image, logo: local?.logo || null }, url: item.href || null, snapshotPrice: item.price || null }];
  });
  let liveProducts = [];
  if (platform === 'ps5') { try { liveProducts = (await getPsStoreFeed('tr-tr', 'latest')).products; } catch {} }
  const titleKey = title => String(title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const liveKeys = new Set(liveProducts.map(item => titleKey(item.name)));
  const uniqueShowcase = products.filter(item => !liveKeys.has(titleKey(item.name)));
  const allProducts = [...liveProducts, ...uniqueShowcase].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const catalogName = platform === 'ps4' ? 'PS4' : 'PS5';
  const value = { updatedAt: new Date().toISOString(), currency: 'TRY', reportingName: `Full ${catalogName} product catalog`, liveCount: liveProducts.length, catalogCount: products.length, catalogDate: '2026-12-08', products: allProducts, source: platform === 'ps4' ? 'PS4 product catalog snapshot' : 'PlayStation Store live feed plus PS5 product catalog snapshot' };
  psStoreShowcaseCache.set(platform, { time: Date.now(), value });
  return value;
}

async function getPSGameArtwork(productId, locale = 'tr-tr') {
  const id = String(productId || '').replace(/^ps[45]-/i, '');
  if (!/^[a-z0-9_-]{8,120}$/i.test(id)) throw new Error('Invalid PlayStation product ID');
  const key = `${locale}:${id}`;
  if (psGameArtCache.has(key)) return psGameArtCache.get(key);
  if (psGameArtPending.has(key)) return psGameArtPending.get(key);
  const pending = (async () => {
    let lastError = null;
    for (const pageLocale of new Set([locale, 'en-us'])) {
      try {
        const pageUrl = `https://store.playstation.com/${pageLocale}/product/${encodeURIComponent(id)}`;
        const response = await fetch(pageUrl, { signal: AbortSignal.timeout(20000) });
        if (!response.ok || new URL(response.url).hostname !== 'store.playstation.com') throw new Error(`PlayStation product page returned HTTP ${response.status}`);
        const contentLength = Number(response.headers.get('content-length')) || 0;
        if (contentLength > 8 * 1024 * 1024) throw new Error('PlayStation product page is too large');
        const html = await response.text();
        if (html.length > 8 * 1024 * 1024) throw new Error('PlayStation product page is too large');
        if (/\/error(?:\/|$)/.test(new URL(response.url).pathname)) throw new Error('PlayStation product page is not available in this region');
        const media = new Map();
        // Media entries can list their keys in any order, so read role, type and URL from each object.
        for (const match of html.matchAll(/\{[^{}]*"__typename":"Media"[^{}]*\}/g)) {
          const object = match[0];
          const role = object.match(/"role":"([A-Z0-9_]+)"/)?.[1];
          const type = object.match(/"type":"([A-Z]+)"/)?.[1];
          const url = object.match(/"url":"(https:[^"]+)"/)?.[1]?.replace(/\\\//g, '/');
          if (role && type === 'IMAGE' && url) media.set(role, url);
        }
        const result = {
          hero: media.get('BACKGROUND') || media.get('SIXTEEN_BY_NINE_BANNER') || media.get('FOUR_BY_THREE_BANNER') || null,
          logo: media.get('LOGO') || null,
        };
        if (!result.hero && !result.logo) throw new Error('PlayStation did not provide game-specific artwork');
        psGameArtCache.set(key, result);
        if (psGameArtCache.size > 400) psGameArtCache.delete(psGameArtCache.keys().next().value);
        return result;
      } catch (error) { lastError = error; }
    }
    throw lastError || new Error('PlayStation game artwork is unavailable');
  })();
  psGameArtPending.set(key, pending);
  try { return await pending; }
  finally { if (psGameArtPending.get(key) === pending) psGameArtPending.delete(key); }
}

// Response encoding: pick the strongest encoding the client accepts (br > gzip > deflate).
// Same-port mirror for the built-in Minecraft page, reachable as minecraft.localhost.
// The host page is cross-origin isolated, so the mirror adds a cross-origin
// resource policy and removes frame-blocking headers from the game page.
// Extra page script for the Minecraft mirror: hides the GitHub/Discord row and
// the credits line under the main menu.
const MINECRAFT_INJECT = `<style>[class^="menu-row-"],[class^="creditsButton-"],[class^="bottom-info-"],[class^="edition-"]{display:none!important}`
  + `[class^="minecraft-"]{background-image:url("/__minecraft-logo.png")!important;background-size:contain!important;background-position:center!important;background-repeat:no-repeat!important}</style>`
  + `<script>(()=>{const NW=window.Worker;if(NW){function FW(u,o){try{const a=new URL(typeof u==='string'?u:String((u&&u.url)||u),location.href);if(a.origin===location.origin&&/\\.js$/.test(a.pathname)){a.searchParams.set('__mcw','1');u=a.href}}catch(e){}return new NW(u,o)}FW.prototype=NW.prototype;try{Object.setPrototypeOf(FW,NW)}catch(e){}window.Worker=FW;}})();<\/script>`
  + `<script>(()=>{if(navigator.serviceWorker&&navigator.serviceWorker.getRegistrations){navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.unregister())).catch(()=>{});}`
  + `if(window.caches&&caches.keys){caches.keys().then(ks=>ks.forEach(k=>caches.delete(k))).catch(()=>{});}`
  + `const hide=()=>{const root=document.getElementById('ui-root');if(!root)return;`
  + `root.querySelectorAll('[class^="menu-row-"],[class^="creditsButton-"],[class^="bottom-info-"]').forEach(n=>n.style.setProperty('display','none','important'));`
  + `root.querySelectorAll('button,a').forEach(n=>{if(/^(GitHub|Discord|Official Discord|TG)$/i.test(n.textContent.trim())){const row=n.closest('[class^="menu-row-"]');(row||n).style.setProperty('display','none','important');}});};`
  + `new MutationObserver(hide).observe(document.documentElement,{childList:true,subtree:true});`
  + `document.addEventListener('DOMContentLoaded',hide);hide();})();<\/script>`
  + `<script>(function(){if(window.__gamesimuGamepad)return;window.__gamesimuGamepad=true;var pressed=new Set();var keyName={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',Space:' ',Escape:'Escape',ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight',KeyE:'e',KeyF:'f',ShiftLeft:'Shift',Tab:'Tab'};var keyCode={KeyW:87,KeyA:65,KeyS:83,KeyD:68,Space:32,Escape:27,ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39,KeyE:69,KeyF:70,ShiftLeft:16,Tab:9};function dispatch(type,code){var key=keyName[code]||code;var kc=keyCode[code]||0;try{window.dispatchEvent(new KeyboardEvent(type,{key:key,code:code,keyCode:kc,which:kc,bubbles:true,cancelable:true}));}catch(e){}try{document.dispatchEvent(new KeyboardEvent(type,{key:key,code:code,keyCode:kc,which:kc,bubbles:true,cancelable:true}));}catch(e){}}window.addEventListener('message',function(e){var d=e.data;if(!d||d.source!=='gamesimu-gamepad')return;if(d.type==='mousemove'){try{window.dispatchEvent(new MouseEvent('mousemove',{movementX:d.movementX||0,movementY:d.movementY||0,bubbles:true,cancelable:true}));}catch(e){}return;}if(d.type==='keydown'||d.type==='keyup'){if(d.type==='keydown'){if(!pressed.has(d.code)){pressed.add(d.code);dispatch('keydown',d.code);}}else{if(pressed.has(d.code)){pressed.delete(d.code);dispatch('keyup',d.code);}}}});})();<\/script>`;

function proxyMinecraft(req, res) {
  // The game's own logo is replaced by the official Minecraft wordmark.
  if (req.url === '/__minecraft-logo.png') {
    const file = path.join(root, 'assets', 'library', 'browser-minecraft', 'logo-v3.png');
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    res.end(body);
    return;
  }
  // The game page registers a service worker; keep it out so the mirror always
  // serves the current page with its menu extras hidden.
  if (/^\/service-worker\.js(?:\?|$)/.test(req.url)) {
    res.writeHead(404, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
    res.end('');
    return;
  }
  const target = new URL(req.url, 'https://mcraft.fun');
  const headers = { ...req.headers, host: 'mcraft.fun', origin: 'https://mcraft.fun', referer: 'https://mcraft.fun/' };
  for (const key of ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'upgrade', 'accept-encoding']) delete headers[key];
  const proxyReq = https.request({ hostname: 'mcraft.fun', port: 443, path: target.pathname + target.search, method: req.method, headers }, (proxyRes) => {
    const responseHeaders = { ...proxyRes.headers };
    for (const key of ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'x-frame-options', 'content-security-policy', 'content-security-policy-report-only']) delete responseHeaders[key];
    responseHeaders['cross-origin-resource-policy'] = 'cross-origin';
    // Worker scripts (mesher.js and the singleplayer server workers) must carry
    // the same credentialless isolation as the page, or Chromium blocks them.
    if (String(responseHeaders['content-type'] || '').toLowerCase().includes('javascript')) {
      responseHeaders['cross-origin-embedder-policy'] = 'credentialless';
      // Never keep an old copy without that header in the browser cache.
      responseHeaders['cache-control'] = 'no-store';
      delete responseHeaders['etag']; delete responseHeaders['last-modified']; delete responseHeaders['expires'];
    }
    // The host page is cross-origin isolated; Chromium only embeds a frame whose
    // document is isolated in the same credentialless way.
    if (String(responseHeaders['content-type'] || '').toLowerCase().includes('text/html')) {
      responseHeaders['cross-origin-opener-policy'] = 'same-origin';
      responseHeaders['cross-origin-embedder-policy'] = 'credentialless';
      responseHeaders['cache-control'] = 'no-store';
      const chunks = [];
      proxyRes.on('data', (chunk) => chunks.push(chunk));
      proxyRes.on('end', () => {
        let html = Buffer.concat(chunks).toString('utf8');
        html = html.replace('</body>', `${MINECRAFT_INJECT}</body>`);
        const body = Buffer.from(html, 'utf8');
        delete responseHeaders['content-length'];
        responseHeaders['content-length'] = String(body.length);
        delete responseHeaders['content-encoding'];
        res.writeHead(proxyRes.statusCode || 200, responseHeaders);
        res.end(body);
      });
      return;
    }
    if (responseHeaders.location) {
      try {
        const loc = new URL(responseHeaders.location, 'https://mcraft.fun');
        if (loc.hostname === 'mcraft.fun') responseHeaders.location = `http://${req.headers.host}${loc.pathname}${loc.search}${loc.hash}`;
      } catch {}
    }
    res.writeHead(proxyRes.statusCode || 200, responseHeaders);
    proxyRes.pipe(res);
  });
  proxyReq.on('error', (error) => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Proxy error: ' + error.message);
  });
  req.pipe(proxyReq);
}

function pickEncoding(req) {
  const weights = new Map();
  for (const part of String(req.headers['accept-encoding'] || '').split(',')) {
    const [rawName, ...params] = part.trim().toLowerCase().split(';');
    const name = rawName.trim();
    if (!name) continue;
    let q = 1;
    for (const param of params) {
      const match = /^\s*q\s*=\s*([0-9.]+)\s*$/.exec(param);
      if (match) q = Number(match[1]);
    }
    weights.set(name, q);
  }
  const allowed = name => (weights.has(name) ? weights.get(name) > 0 : (weights.get('*') || 0) > 0);
  for (const name of ['br', 'gzip', 'deflate']) if (allowed(name)) return name;
  return null;
}

const compressibleType = type => /^(?:text\/|application\/(?:json|manifest\+json)|image\/svg)/i.test(type);

// Compressed JSON bodies are cached per payload object, so the large catalog is
// compressed once and reused for every visitor until the 5-minute cache expires.
const jsonBodyCache = new WeakMap();
function sendJson(req, res, status, headers, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const encoding = text.length >= 1024 ? pickEncoding(req) : null;
  let body;
  if (encoding) {
    const cacheable = value && typeof value === 'object';
    let cached = cacheable ? jsonBodyCache.get(value) : null;
    if (cacheable && !cached) { cached = new Map(); jsonBodyCache.set(value, cached); }
    body = cached?.get(encoding);
    if (!body) {
      body = encoding === 'br'
        ? zlib.brotliCompressSync(text, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
        : encoding === 'gzip' ? zlib.gzipSync(text) : zlib.deflateSync(text);
      cached?.set(encoding, body);
    }
  } else {
    body = Buffer.from(text);
  }
  const out = { 'Content-Type': 'application/json; charset=utf-8', ...headers, 'Content-Length': body.length };
  if (encoding) { out['Content-Encoding'] = encoding; out['Vary'] = 'Accept-Encoding'; }
  res.writeHead(status, out);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer((req, res) => {
  const hostName = String(req.headers.host || '').split(':')[0].toLowerCase();
  if (hostName === 'fiveplay.localhost') { proxyFivePlay(req, res); return; }
  if (hostName === 'mc.localhost' || hostName === 'minecraft.localhost') { proxyMinecraft(req, res); return; }

  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end('Bad request'); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', 'Allow': 'GET, HEAD' }).end('Method not allowed');
    return;
  }
  if (pathname.startsWith('/proxy/ps2')) { proxyPs2(req, res); return; }
  if (pathname === '/api/psstore/art') {
    const requested = new URL(req.url, 'http://localhost').searchParams.get('url') || '';
    let imageUrl;
    try { imageUrl = new URL(requested); } catch { res.writeHead(400).end('Invalid artwork URL'); return; }
    if (imageUrl.protocol !== 'https:' || imageUrl.hostname !== 'image.api.playstation.com' || imageUrl.username || imageUrl.password) {
      res.writeHead(403).end('Artwork host is not allowed'); return;
    }
    const cached = psArtCache.get(imageUrl.href);
    if (cached) {
      res.writeHead(200, { 'Content-Type': cached.type, 'Content-Length': cached.bytes.length, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      res.end(cached.bytes); return;
    }
    fetch(imageUrl, { signal: AbortSignal.timeout(15000), redirect: 'error', headers: { accept: 'image/avif,image/webp,image/png,image/jpeg' } }).then(async response => {
      if (!response.ok) throw new Error(`Artwork server returned HTTP ${response.status}`);
      const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (!type.startsWith('image/')) throw new Error('Artwork response was not an image');
      const declared = Number(response.headers.get('content-length')) || 0;
      if (declared > 16 * 1024 * 1024) throw new Error('Artwork is too large');
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 16 * 1024 * 1024) throw new Error('Artwork is empty or too large');
      while (psArtCacheBytes + bytes.length > 80 * 1024 * 1024 && psArtCache.size) {
        const [oldKey, oldValue] = psArtCache.entries().next().value;
        psArtCache.delete(oldKey); psArtCacheBytes -= oldValue.bytes.length;
      }
      psArtCache.set(imageUrl.href, { bytes, type }); psArtCacheBytes += bytes.length;
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      res.end(bytes);
    }).catch(error => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`Artwork unavailable: ${error.message}`);
    });
    return;
  }
  if (pathname === '/api/psstore/game-art') {
    const query = new URL(req.url, 'http://localhost').searchParams;
    const product = query.get('product') || '';
    const requestedLocale = (query.get('locale') || 'tr-tr').toLowerCase();
    const locale = ['tr-tr','en-us','en-gb','de-de','fr-fr'].includes(requestedLocale) ? requestedLocale : 'tr-tr';
    getPSGameArtwork(product, locale).then(art => {
      sendJson(req, res, 200, { 'Cache-Control': 'public, max-age=1800' }, art);
    }).catch(error => {
      sendJson(req, res, 502, { 'Cache-Control': 'no-store' }, { error: 'Game-specific PlayStation artwork is unavailable', detail: error.message });
    });
    return;
  }
  if (pathname === '/api/psstore/showcase') {
    const showcasePlatform = new URL(req.url, 'http://localhost').searchParams.get('platform') === 'ps4' ? 'ps4' : 'ps5';
    getShowcaseCatalog(showcasePlatform).then(data => {
      sendJson(req, res, 200, { 'Cache-Control': 'no-store' }, data);
    }).catch(error => {
      sendJson(req, res, 500, { 'Cache-Control': 'no-store' }, { error: 'The curated game catalog could not be loaded', detail: error.message });
    });
    return;
  }
  if (pathname === '/api/psstore/latest' || pathname === '/api/psstore/deals') {
    if (req.method !== 'GET') { res.writeHead(405, {'Content-Type':'application/json'}).end('{"error":"GET only"}'); return; }
    const requested = new URL(req.url, 'http://localhost').searchParams.get('locale') || 'tr-tr';
    const locale = ['tr-tr','en-us','en-gb','de-de','fr-fr'].includes(requested.toLowerCase()) ? requested.toLowerCase() : 'tr-tr';
    const feedType = pathname.endsWith('/deals') ? 'deals' : 'latest';
    const feedPlatform = new URL(req.url, 'http://localhost').searchParams.get('platform') === 'ps4' ? 'ps4' : 'ps5';
    const cacheKey = `${locale}:${feedType}:${feedPlatform}`;
    const force = new URL(req.url, 'http://localhost').searchParams.get('refresh') === '1';
    getPsStoreFeed(locale, feedType, force, feedPlatform).then(data => {
      sendJson(req, res, 200, { 'Cache-Control': 'no-store' }, data);
    }).catch(error => {
      const stale = psStoreCache.get(cacheKey)?.value;
      sendJson(req, res, stale ? 200 : 502, { 'Cache-Control': 'no-store' }, stale ? {...stale, stale:true} : {error:'PlayStation Store is temporarily unavailable', detail:error.message});
    });
    return;
  }
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(root + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  fs.stat(target, (err, stat) => {
    if (!err && stat.isDirectory()) { res.writeHead(302, { Location: (pathname.endsWith('/') ? pathname : pathname + '/') + 'index.html' }); res.end(); return; }
    if (err || !stat.isFile()) { res.writeHead(404, {'Content-Type':'text/plain; charset=utf-8'}).end('Not found'); return; }
    const type = mime.get(path.extname(target).toLowerCase()) || 'application/octet-stream';
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      // Game art can be replaced in place, so those files always revalidate.
      'Cache-Control': /^\/assets\/library\//.test(pathname) ? 'no-cache' : /^\/(?:assets|fonts)\//.test(pathname) ? 'public, max-age=86400, stale-while-revalidate=604800' : 'no-cache',
      'ETag': etag,
      'Last-Modified': stat.mtime.toUTCString(),
    };
    if (pathname.startsWith('/ps3/') || pathname.startsWith('/ps4/')) {
      headers['Cross-Origin-Opener-Policy'] = 'same-origin';
      headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
    } else if (/javascript/.test(type)) {
      // Under a credentialless page Chromium requires worker scripts to carry COEP too.
      headers['Cross-Origin-Embedder-Policy'] = 'credentialless';
    } else if (type.startsWith('text/html')) {
      // The embedded FivePlay game needs cross-origin isolation for its data
      // loader. credentialless keeps PlayStation artwork loading normally.
      headers['Cross-Origin-Opener-Policy'] = 'same-origin';
      headers['Cross-Origin-Embedder-Policy'] = 'credentialless';
    }
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
    const encoding = stat.size >= 1024 && compressibleType(type) ? pickEncoding(req) : null;
    if (encoding) {
      headers['Content-Encoding'] = encoding;
      headers['Vary'] = 'Accept-Encoding';
    } else {
      headers['Content-Length'] = stat.size;
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const file = fs.createReadStream(target);
    file.on('error', () => res.destroy());
    if (!encoding) { file.pipe(res); return; }
    const encoder = encoding === 'br'
      ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
      : encoding === 'gzip' ? zlib.createGzip({ level: 6 }) : zlib.createDeflate({ level: 6 });
    file.pipe(encoder).pipe(res);
  });
});
await removeOldDemoPlaceholders();
server.listen(port, host, () => {
  // Start-PS4.bat sets GAMESIMU_START=ps4 so the browser opens the PS4
  // interface; Start-Gamesimu.bat leaves it unset and opens the PS5 one.
  const startPath = process.env.GAMESIMU_START === 'ps4' ? 'ps4/index.html' : '';
  const url = `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/${startPath}`;
  console.log(`Gamesimu snapshot: ${url}`);
  if (host === '127.0.0.1') console.log('Keep this window open while using the interface. Press Ctrl+C to stop.');
  if (process.env.GAMESIMU_NO_OPEN === '1') return;
  if (host === '127.0.0.1' && process.platform === 'win32') spawn('cmd', ['/c','start','',url], {stdio:'ignore', windowsHide:true, detached:true}).unref();
  else if (host === '127.0.0.1' && process.platform === 'darwin') spawn('open', [url], {stdio:'ignore', detached:true}).unref();
  else if (host === '127.0.0.1') spawn('xdg-open', [url], {stdio:'ignore', detached:true}).unref();
});
