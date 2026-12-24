(function installAnalytics() {
  const ID = "G-7DR33FK6TX";
  const CONSENT_KEY = "gamesimu.analytics-consent.v1";
  const consentRequired = false;
  const excluded = (path) => /^\/validation(?:\/|$)/i.test(path);
  const canonical = (path) => path.replace(/^\/releases\/[a-f0-9]+(?=\/)/, "");
  if (excluded(canonical(location.pathname)) || window.GameSimuAnalytics) return;
  try {
    if (window.parent !== window && window.parent.GameSimuAnalytics) {
      window.GameSimuAnalytics = Object.freeze({ delegated: true });
      return;
    }
  } catch {
  }
  const veto = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1";
  const readConsent = () => {
    try {
      const value = JSON.parse(localStorage.getItem(CONSENT_KEY));
      return value?.version === 1 && ["granted", "denied"].includes(value.analytics) && value.expires > Date.now() ? value.analytics : null;
    } catch {
      return null;
    }
  };
  let consent = readConsent(), loaded = false, started = false, observer = null;
  let scheduled = false, lastRoute = null, lastRealURL = location.href;
  const mayTrack = () => (consent === "granted" || consent === null && !consentRequired) && !veto() && !excluded(canonical(location.pathname));
  const disable = () => {
    window["ga-disable-" + ID] = !mayTrack();
  };
  const adsDenied = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
  const route = () => {
    const path = canonical(location.pathname);
    const game = document.getElementById("browser-game");
    if (game && !game.hidden) {
      try {
        const url2 = new URL(game.src, location.href);
        if (url2.origin === location.origin && /^\/simulations\/[^/]+\/index\.html$/.test(canonical(url2.pathname))) {
          return { url: location.origin + canonical(url2.pathname), title: game.title || document.title };
        }
      } catch {
      }
    }
    const view = window.__app?.router?.current?.name;
    const url = location.origin + path;
    return view && view !== "home" && (path === "/" || path === "/index.html") ? { url: url + "?view=" + encodeURIComponent(view), title: document.title + " \xE2\u20AC\u201D " + view } : { url, title: document.title };
  };
  function sync() {
    scheduled = false;
    disable();
    if (!mayTrack() || !started) return;
    const next = route(), realChanged = location.href !== lastRealURL;
    lastRealURL = location.href;
    if (!lastRoute) {
      lastRoute = next;
      return;
    }
    if (next.url === lastRoute.url) return;
    const previous = lastRoute;
    lastRoute = next;
    if (realChanged) return;
    window.gtag("event", "page_view", {
      send_to: ID,
      page_location: next.url,
      page_title: next.title,
      page_referrer: previous.url
    });
  }
  function schedule() {
    if (scheduled || !mayTrack()) return;
    scheduled = true;
    queueMicrotask(sync);
  }
  function observe() {
    if (observer || !document.body) return;
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "src"] });
  }
  function start() {
    disable();
    if (!mayTrack()) return;
    lastRoute = route();
    lastRealURL = location.href;
    observe();
    if (started) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function() {
      window.dataLayer.push(arguments);
    };
    window.gtag("consent", "default", { ...adsDenied, analytics_storage: "granted" });
    window.gtag("js", /* @__PURE__ */ new Date());
    window.gtag("config", ID, { send_page_view: true, allow_google_signals: false, allow_ad_personalization_signals: false });
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    script.id = "gamesimu-ga4";
    script.onload = () => {
      loaded = true;
    };
    document.head.append(script);
  }
  function eraseAnalyticsCookies() {
    for (const entry of document.cookie.split(";")) {
      const name = entry.trim().split("=")[0];
      if (!/^_ga(?:_|$)/.test(name)) continue;
      for (const domain of ["", location.hostname, ".gamesimu.com"]) {
        document.cookie = name + "=; Max-Age=0; Path=/; SameSite=Lax" + (domain ? "; Domain=" + domain : "");
      }
    }
  }
  function applyConsent() {
    disable();
    if (mayTrack()) {
      if (started) window.gtag("consent", "update", { ...adsDenied, analytics_storage: "granted" });
      start();
    } else {
      observer?.disconnect();
      observer = null;
      if (started) window.gtag("consent", "update", { ...adsDenied, analytics_storage: "denied" });
      eraseAnalyticsCookies();
    }
  }
  window.GameSimuAnalytics = Object.freeze({
    measurementId: ID,
    consentRequired,
    get enabled() {
      return mayTrack();
    },
    get loaded() {
      return loaded;
    },
    setConsent(value) {
      if (value !== "granted" && value !== "denied") throw new TypeError("Expected granted or denied analytics consent.");
      consent = value;
      try {
        localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: 1, analytics: value, expires: Date.now() + 183 * 864e5 }));
      } catch {
      }
      applyConsent();
    }
  });
  addEventListener("gamesimu:analytics-consent", (event) => {
    if (event.detail?.analytics === "granted" || event.detail?.analytics === "denied") window.GameSimuAnalytics.setConsent(event.detail.analytics);
  });
  addEventListener("storage", (event) => {
    if (event.key === CONSENT_KEY) {
      consent = readConsent();
      applyConsent();
    }
  });
  for (const name of ["pushState", "replaceState"]) {
    const original = history[name];
    history[name] = function(...args) {
      try {
        if (excluded(canonical(new URL(args[2] || location.href, location.href).pathname))) window["ga-disable-" + ID] = true;
      } catch {
      }
      let result;
      try {
        result = Reflect.apply(original, this, args);
      } finally {
        disable();
      }
      schedule();
      return result;
    };
  }
  addEventListener("popstate", () => {
    disable();
    schedule();
  });
  addEventListener("hashchange", schedule);
  addEventListener("pagehide", () => {
    observer?.disconnect();
    observer = null;
  });
  addEventListener("pageshow", () => {
    if (mayTrack()) {
      lastRoute = route();
      lastRealURL = location.href;
      observe();
    }
  });
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", start, { once: true });
  else start();
  disable();
})();
