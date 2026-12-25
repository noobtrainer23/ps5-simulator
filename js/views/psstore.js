import { h, escapeHtml } from '../util.js';
import { icon } from '../icons.js';
import { heroBg } from '../ui/herobg.js';
import { api, on, pushNotification, state } from '../state.js';
import { confirmDialog, textDialog } from '../ui/dialogs.js';
import { gameSizeGB, gameSizeBytes, formatSizeGB } from '../game-sizes.js';

const DEFAULT_LOCALE = 'tr-tr';
// Keep a small, fixed window of cards in the DOM. Paging replaces the cards
// instead of appending to an ever growing list that slows down navigation.
const PRODUCT_PAGE_SIZE = 12;
let memo = new Map();
let pending = new Map();

export function loadPSStoreFeed(type = 'latest', locale = DEFAULT_LOCALE, force = false) {
  const cacheKey = `${type}:${locale}`;
  const cached = memo.get(cacheKey);
  if (!force && cached && Date.now() - cached.time < 4 * 60 * 1000) return Promise.resolve(cached.value);
  if (pending.has(cacheKey)) return pending.get(cacheKey);
  const request = (async () => {
    const staticFile = type === 'catalog' ? 'showcase' : type === 'deals' ? 'deals' : 'latest';
    const path = window.browserStaticHost
      ? `data/psstore/${staticFile}.json`
      : type === 'catalog' ? '/api/psstore/showcase' : `/api/psstore/${type === 'deals' ? 'deals' : 'latest'}?locale=${encodeURIComponent(locale)}${force ? '&refresh=1' : ''}`;
    const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(18000) });
    let data;
    try { data = await response.json(); }
    catch { throw new Error(`The Store returned an invalid response (HTTP ${response.status}).`); }
    if (!response.ok && !data.products) throw new Error(data.error || 'PlayStation Store is temporarily unavailable');
    if (!Array.isArray(data.products)) throw new Error(data.error || 'No PlayStation Store games were returned');
    memo.set(cacheKey, { time: Date.now(), value: data });
    return data;
  })();
  pending.set(cacheKey, request);
  return request.finally(() => pending.delete(cacheKey));
}

export const loadPSStoreLatest = (locale = DEFAULT_LOCALE, force = false) => loadPSStoreFeed('latest', locale, force);

export class PSStoreView {
  constructor(router) {
    this.router = router;
    this.name = 'store';
    this.usesHero = true;
    // A static backdrop keeps scrolling smooth over the image-heavy catalog.
    this.usesCanvas = false;
    this.active = false;
    this.tab = 'catalog';
    this.locale = DEFAULT_LOCALE;
    this.products = [];
    this.loading = false;
    this.error = '';
    this.focusIndex = 0;
    this.page = 0;
    this.loadingTab = null;
    this.purchasingIds = new Set();
    this.el = h('section', { class: 'view ps-store-view' });
    this.build();
    on('games', () => this.active && this.renderProducts());
  }

  build() {
    this.brand = h('div', { class: 'ps-store-brand' },
      h('span', { class: 'ps-store-brand-mark', html: icon('psStore') }),
      h('span', { class: 'ps-store-brand-shapes', html: icon('psShapes') }),
      h('b', { text: 'PlayStation Store' })
    );
    this.catalogBtn = h('button', { class: 'ps-store-tab selected', text: 'All games', onclick: () => this.setTab('catalog') });
    this.latestBtn = h('button', { class: 'ps-store-tab', text: 'New releases', onclick: () => this.setTab('latest') });
    this.dealsBtn = h('button', { class: 'ps-store-tab', text: 'Deals', onclick: () => this.setTab('deals') });
    this.search = h('input', { class: 'ps-store-search', type: 'search', placeholder: 'Search latest PS5 games', 'aria-label': 'Search the latest PS5 games' });
    this.search.addEventListener('input', () => { this.focusIndex = 0; this.page = 0; this.filteredCache = null; this.renderProducts(); });
    this.refreshBtn = h('button', { class: 'ps-store-refresh', title: 'Refresh PlayStation Store data', html: icon('refresh'), onclick: () => this.load(true) });
    this.status = h('div', { class: 'ps-store-status', text: 'Connecting to the PlayStation Store…' });
    this.featureArt = h('div', { class: 'ps-store-feature-art' });
    this.featureLogo = h('img', { class: 'ps-store-feature-logo', alt: '', hidden: true });
    this.featureTitle = h('h2', { class: 'ps-store-feature-title', text: 'Choose a game' });
    this.featureMeta = h('p', { class: 'ps-store-feature-meta', text: 'Game artwork and details appear here.' });
    this.featured = h('section', { class: 'ps-store-feature', 'aria-live': 'polite' }, this.featureArt, h('div', { class: 'ps-store-feature-copy' }, this.featureLogo, this.featureTitle, this.featureMeta));
    this.grid = h('div', { class: 'ps-store-grid' });
    this.artObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        const image = entry.target;
        if (entry.isIntersecting) {
          if (!image.src && image.dataset.storeSrc) image.src = image.dataset.storeSrc;
        } else if (image.src) {
          image.removeAttribute('src');
        }
      }
    }, { root: null, rootMargin: '180px' }) : null;
    this.previousPageBtn = h('button', { class: 'ps-store-page-btn', text: 'Previous', onclick: () => this.setPage(this.page - 1) });
    this.pageLabel = h('span', { class: 'ps-store-page-label', text: '' });
    this.nextPageBtn = h('button', { class: 'ps-store-page-btn', text: 'Next', onclick: () => this.setPage(this.page + 1) });
    this.pager = h('nav', { class: 'ps-store-pager', 'aria-label': 'Store pages' }, this.previousPageBtn, this.pageLabel, this.nextPageBtn);
    this.body = h('div', { class: 'ps-store-body' }, this.status, this.featured, this.grid, this.pager);
    this.hints = h('div', { class: 'ps-store-hints', text: 'Select a game to add it to the Home row · Checkout here is simulated and never charges money.' });
    this.el.append(
      h('header', { class: 'ps-store-header' }, this.brand, h('div', { class: 'ps-store-toolbar' }, this.catalogBtn, this.latestBtn, this.dealsBtn, this.search, this.refreshBtn)),
      this.body,
      this.hints
    );
  }

  setTab(tab) {
    this.tab = tab;
    this.catalogBtn.classList.toggle('selected', tab === 'catalog');
    this.latestBtn.classList.toggle('selected', tab === 'latest');
    this.dealsBtn.classList.toggle('selected', tab === 'deals');
    this.focusIndex = 0;
    this.page = 0;
    this.filteredCache = null;
    this.renderProducts();
    if (this.active && this.loadedTab !== tab && this.loadingTab !== tab) this.load();
  }

  async load(force = false) {
    const requestedTab = this.tab;
    // Only one catalog request at a time. A tab switch is picked up in finally.
    if (this.loadingTab) return;
    this.loadingTab = requestedTab;
    this.loading = true;
    this.error = '';
    this.status.textContent = 'Loading current PlayStation Store prices…';
    this.grid.replaceChildren();
    try {
      const data = await loadPSStoreFeed(requestedTab, this.locale, force);
      if (this.tab === requestedTab) {
        this.products = data.products;
        this.filteredCache = null;
        this.loadedTab = requestedTab;
        this.updatedAt = data.updatedAt;
        this.stale = !!data.stale;
        this.currency = data.currency || 'TRY';
        this.liveCount = Number(data.liveCount) || 0;
        this.catalogCount = Number(data.catalogCount) || 0;
        this.catalogDate = data.catalogDate || '';
      }
      if (this.tab === requestedTab) this.renderProducts();
    } catch {
      if (this.tab === requestedTab) {
        this.error = 'The PlayStation Store could not be reached. Check your internet connection and try again.';
        this.status.textContent = this.error;
        this.grid.replaceChildren();
      }
    } finally {
      if (this.loadingTab === requestedTab) this.loadingTab = null;
      this.loading = !!this.loadingTab;
      if (this.tab === requestedTab && !this.loading) this.renderProducts();
      if (this.active && this.tab !== requestedTab && this.loadingTab !== this.tab && this.loadedTab !== this.tab) this.load();
    }
  }

  filteredProducts() {
    const term = this.search.value.trim().toLocaleLowerCase();
    const cacheKey = `${this.tab}:${term}`;
    if (this.filteredCache?.key === cacheKey) return this.filteredCache.value;
    let products = this.products;
    if (this.tab === 'deals') {
      products = products.filter(p => p.price?.discountText || (p.price?.basePrice && p.price?.discountedPrice && p.price.basePrice !== p.price.discountedPrice));
      const discount = p => Number(String(p.price?.discountText || '').match(/\d+/)?.[0] || 0);
      products = [...products].sort((a, b) => discount(b) - discount(a));
    } else {
      products = [...products].sort((a, b) => (Date.parse(b.releaseDate || '') || 0) - (Date.parse(a.releaseDate || '') || 0));
    }
    if (term) products = products.filter(p => p.name.toLocaleLowerCase().includes(term));
    this.filteredCache = { key: cacheKey, value: products };
    return products;
  }

  renderProducts() {
    if (this.loading) return;
    const generation = (this.renderGeneration || 0) + 1;
    this.renderGeneration = generation;
    const matches = this.filteredProducts();
    const pageCount = Math.max(1, Math.ceil(matches.length / PRODUCT_PAGE_SIZE));
    this.page = Math.max(0, Math.min(this.page, pageCount - 1));
    const start = this.page * PRODUCT_PAGE_SIZE;
    const products = matches.slice(start, start + PRODUCT_PAGE_SIZE);
    this.renderedProductCount = products.length;
    this.pageStart = start;
    this.pageEnd = start + products.length;
    this.artObserver?.disconnect();
    this.grid.replaceChildren();
    this.grid.scrollTop = 0;
    if (this.error) { this.status.textContent = this.error; return; }
    const date = this.updatedAt ? new Date(this.updatedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
    const region = this.locale === 'tr-tr' ? 'Türkiye' : this.locale.toUpperCase();
    this.status.textContent = products.length
      ? window.browserStaticHost && this.tab === 'catalog'
        ? `PlayStation Store snapshot · ${matches.length.toLocaleString()} PS5 games · prices from ${this.updatedAt ? new Date(this.updatedAt).toLocaleDateString() : 'the snapshot'}`
        : `${this.tab === 'catalog' ? `PS5 catalog · ${this.catalogCount.toLocaleString()} listings · ${this.liveCount} live updates${this.catalogDate ? ` · snapshot ${this.catalogDate}` : ''}` : this.tab === 'deals' ? 'Top discounts' : 'Newest releases'} · ${this.tab === 'catalog' ? 'alphabetical' : region} · ${matches.length.toLocaleString()} games${this.tab === 'catalog' ? '' : ` · ${this.stale ? 'cached, last updated' : 'updated'}${date ? ` ${date}` : ''}`}`
      : this.tab === 'deals' ? 'No PS5 discounts are listed right now.' : 'No games match that search in the latest PS5 feed.';
    this.appendCards(matches, start, start + products.length);
    this.pageLabel.textContent = `${matches.length ? this.page + 1 : 0} / ${matches.length ? pageCount : 0}`;
    this.previousPageBtn.disabled = this.page <= 0 || !matches.length;
    this.nextPageBtn.disabled = this.page >= pageCount - 1 || !matches.length;
    const cards = [...this.grid.querySelectorAll('.ps-store-card')];
    const localFocus = Math.max(0, Math.min(this.focusIndex - this.pageStart, cards.length - 1));
    this.focusIndex = this.pageStart + localFocus;
    if (cards.length) cards[localFocus].classList.add('focused');
    this.setFeatured(matches[this.focusIndex]);
    this.grid.scrollTop = 0;
  }

  setPage(page, focusIndex = null) {
    const count = Math.max(1, Math.ceil(this.filteredProducts().length / PRODUCT_PAGE_SIZE));
    this.page = Math.max(0, Math.min(Number(page) || 0, count - 1));
    this.focusIndex = focusIndex ?? this.page * PRODUCT_PAGE_SIZE;
    this.renderProducts();
    this.focusCard(this.focusIndex);
  }

  setFeatured(product) {
    if (!product) return;
    this.featuredProduct = product;
    const art = product.art?.hero || product.art?.cover;
    const logo = product.art?.logo;
    const safeArt = value => typeof value === 'string' && (value.startsWith('https://image.api.playstation.com/') || /^(?:\/)?assets\/library\//.test(value)) ? value.replace(/["\\\n\r]/g, '') : '';
    const artwork = safeArt(art);
    this.featureArt.style.backgroundImage = artwork ? `url("${artwork}")` : '';
    const logoUrl = safeArt(logo);
    if (logoUrl) { this.featureLogo.src = logoUrl; this.featureLogo.hidden = false; }
    else { this.featureLogo.removeAttribute('src'); this.featureLogo.hidden = true; }
    this.featureTitle.textContent = product.name;
    const platform = product.platforms?.includes('PS5') ? 'PS5' : 'PlayStation Store';
    const classification = product.classification || 'Game';
    this.featureMeta.textContent = [
      classification.startsWith('PS5') ? null : platform,
      classification,
      formatSizeGB(gameSizeGB(product.name, product.id)),
      product.catalogEntry ? 'Catalog listing' : product.price?.discountedPrice || product.price?.basePrice || 'Price unavailable',
    ].filter(Boolean).join(' · ');
    clearTimeout(this.heroTimer);
    this.heroTimer = setTimeout(() => { if (this.active) heroBg.set(artwork || null, { blur: true, still: true }); }, 150);
    this.queueFeaturedArt(product);
  }

  /** Fetch the game's own logo and 16:9 background from PlayStation when the listing has none. */
  queueFeaturedArt(product) {
    const art = product.art || {};
    const hasLogo = typeof art.logo === 'string' && !!art.logo;
    const hasHero = typeof art.hero === 'string' && !!art.hero && !(product.catalogEntry && art.hero === art.cover);
    if (hasLogo && hasHero) return;
    if (product._artState === 'loading' || product._artState === 'done' || product._artState === 'failed') return;
    clearTimeout(this.artTimer);
    this.artAbort?.abort();
    this.artTimer = setTimeout(() => this.loadFeaturedArt(product), 200);
  }

  async loadFeaturedArt(product) {
    if (!product || product._artState === 'loading' || product._artState === 'done' || product._artState === 'failed') return;
    if (window.browserStaticHost) { product._artState = 'failed'; return; }
    if (!/^(?:ps5-)?[a-z0-9_-]{8,120}$/i.test(String(product.id || ''))) return;
    product._artState = 'loading';
    const controller = new AbortController();
    this.artAbort = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(`/api/psstore/game-art?product=${encodeURIComponent(product.id)}&locale=${encodeURIComponent(this.locale)}`, { signal: controller.signal });
      if (!response.ok) throw new Error('unavailable');
      const data = await response.json();
      const good = value => typeof value === 'string' && (value.startsWith('https://image.api.playstation.com/') || /^(?:\/)?assets\/library\//.test(value));
      const art = product.art || (product.art = {});
      let changed = false;
      if (good(data.logo) && !art.logo) { art.logo = data.logo; changed = true; }
      if (good(data.hero) && (!art.hero || (product.catalogEntry && art.hero === art.cover))) { art.hero = data.hero; changed = true; }
      product._artState = changed ? 'done' : 'failed';
      if (changed && this.featuredProduct === product) this.setFeatured(product);
    } catch (error) {
      // A cancelled request (fast scrolling) can be tried again; a real failure is kept.
      product._artState = error?.name === 'AbortError' ? undefined : 'failed';
    } finally {
      clearTimeout(timer);
      if (this.artAbort === controller) this.artAbort = null;
    }
  }

  appendCards(products, start, end) {
    products.slice(start, end).forEach((product, offset) => {
      const index = start + offset;
      const cover = product.art?.cover || product.art?.hero;
      const ownedGame = state.games.find(g => g.source === 'playstation' && g.storeProductId === String(product.id));
      const owned = !!ownedGame;
      const price = product.catalogEntry ? 'Add to Home' : product.price?.isFree ? 'Free' : product.price?.discountedPrice || product.price?.basePrice || 'Price unavailable';
      const card = h('button', { class: 'ps-store-card', 'data-store-index': String(index), 'aria-label': `${product.name}, ${owned ? 'On Home' : price}` });
      const image = cover && (cover.startsWith('https://image.api.playstation.com/') || /^(?:\/)?assets\/library\//.test(cover))
        ? h('img', { alt: '', loading: 'lazy', decoding: 'async', fetchpriority: 'low', 'data-store-src': cover })
        : h('div', { class: 'ps-store-no-art', html: icon('gamepad') });
      if (image.tagName === 'IMG') {
        if (this.artObserver) this.artObserver.observe(image);
        else image.src = cover;
      }
      card.append(image, h('span', { class: 'ps-store-card-copy' },
        h('b', { text: product.name }),
        h('small', { text: `${product.classification || 'PS5 game'} · ${formatSizeGB(gameSizeGB(product.name, product.id))}` }),
        h('strong', { text: owned ? 'On Home' : price }),
        product.price?.discountText ? h('em', { text: product.price.discountText }) : null
      ));
      card.addEventListener('focus', () => this.focusCard(index, false));
      card.addEventListener('click', () => {
        this.focusIndex = index;
        if (owned) this.router.open('hub', { id: ownedGame.id });
        else this.purchase(product, price, card);
      });
      this.grid.append(card);
    });
  }

  async purchase(product, price, card) {
    const productId = String(product.id);
    if (this.purchasingIds.size) return;
    this.purchasingIds.add(productId);
    if (card) { card.disabled = true; card.setAttribute('aria-busy', 'true'); }
    try {
    if (price === 'Price unavailable' && !product.catalogEntry) {
      pushNotification({ title: 'Price unavailable', body: 'The PlayStation Store has not provided a price for this game yet.', kind: 'system', icon: 'info' });
      return;
    }
    // Family and Parental Controls: a PIN before a purchase.
    if (state.settings.parentalRestrictStore && state.settings.parentalPin) {
      const pin = await textDialog({ title: 'Parental Controls', placeholder: 'Enter PIN', secret: true });
      if (pin === null) return;
      if (pin.trim() !== state.settings.parentalPin) {
        pushNotification({ error: true, title: 'Parental Controls', body: 'The PIN is not correct.', kind: 'system', icon: 'info' });
        return;
      }
    }
    const ok = await confirmDialog({
      title: product.name,
      message: product.catalogEntry
        ? 'This is a curated showcase entry. Add it to your Home row as a local interface simulation; no payment is taken, and this does not confirm current PlayStation Store availability.'
        : `${price}\n\nThis is a local purchase simulation. No payment is charged, and it does not unlock the game on PlayStation Network.`,
      confirmLabel: product.catalogEntry ? 'Add to Home' : `Buy · ${price}`,
      cancelLabel: 'Cancel',
    });
    if (!ok) return;
    try {
      const result = await api.purchasePSStoreGame({ ...product, currency: this.currency || 'TRY', installSizeBytes: gameSizeBytes(product.name, product.id) });
      pushNotification({ title: result.alreadyOwned ? 'Already on Home' : 'Added to Home', body: result.game.name, kind: 'library', icon: 'library' });
    } catch (error) {
      pushNotification({ title: 'Could not add game', body: error.message || 'Please try again.', kind: 'system', icon: 'info' });
    }
    } finally {
      this.purchasingIds.delete(productId);
      if (card?.isConnected) { card.disabled = false; card.removeAttribute('aria-busy'); }
    }
  }

  focusCard(index, moveFocus = true) {
    const cards = this.grid.querySelectorAll('.ps-store-card');
    if (!cards.length) return;
    this.focusIndex = Math.max(this.pageStart, Math.min(index, this.pageEnd - 1));
    const card = this.grid.querySelector(`[data-store-index="${this.focusIndex}"]`);
    if (!card) return;
    this.grid.querySelector('.ps-store-card.focused')?.classList.remove('focused');
    card.classList.add('focused');
    this.setFeatured(this.filteredProducts()[this.focusIndex]);
    if (moveFocus) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  handle(action) {
    if (action === 'back') return this.router.back();
    if (action === 'y') { this.search.focus(); return true; }
    if (action === 'l1' || action === 'r1') { this.setTab(action === 'l1' ? 'latest' : 'deals'); return true; }
    if (this.search === document.activeElement) {
      if (action === 'confirm' || action === 'down') { this.search.blur(); this.focusCard(0); return true; }
      return false;
    }
    const cards = [...this.grid.querySelectorAll('.ps-store-card')];
    if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
      const columns = Math.max(1, Math.floor(this.grid.clientWidth / 210));
      const step = action === 'left' ? -1 : action === 'right' ? 1 : action === 'up' ? -columns : columns;
      const target = this.focusIndex + step;
      if (target >= this.pageEnd && this.nextPageBtn && !this.nextPageBtn.disabled) this.setPage(this.page + 1, this.pageEnd);
      else if (target < this.pageStart && this.page > 0) this.setPage(this.page - 1, this.pageStart - 1);
      else this.focusCard(target);
      return true;
    }
    if (action === 'confirm' && cards[this.focusIndex]) { cards[this.focusIndex].click(); return true; }
    return false;
  }

  show(params = {}, dir) {
    this.active = true;
    if (dir !== 'back' && ['catalog','latest','deals'].includes(params.tab)) this.setTab(params.tab);
    if (!this.products.length || this.loadedTab !== this.tab) this.load();
    else this.renderProducts();
  }

  hide() {
    this.active = false;
    clearTimeout(this.artTimer);
    this.artAbort?.abort();
    heroBg.deep(false);
  }
}
