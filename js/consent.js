// Cookie / analytics consent for Zombified (jymer1102 LLC).
// Analytics is OFF until the player clicks "Allow analytics". Nothing is loaded from any analytics provider before that, and the choice can be changed at any time
// from the "Cookie settings" link in the footer. The game itself only uses localStorage (saved game + settings), which is strictly necessary and needs no consent.
//
// SETUP: to turn analytics on, create a Google Analytics 4 property and paste its Measurement ID below (looks like 'G-XXXXXXXXXX').
// While GA_MEASUREMENT_ID is empty, no analytics script is ever loaded, even if a player accepts.
(function () {
  var GA_MEASUREMENT_ID = '';
  var KEY = 'zombified.consent.v1';

  function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function deleteGaCookies() {
    var names = document.cookie.split(';').map(function (c) { return c.split('=')[0].trim(); }).filter(function (n) { return n === '_ga' || n.indexOf('_ga_') === 0 || n === '_gid' || n === '_gat'; });
    var host = location.hostname, parts = host.split('.'), domains = ['', host, '.' + host];
    for (var i = 1; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));
    names.forEach(function (n) { domains.forEach(function (d) { document.cookie = n + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : ''); }); });
  }
  var loaded = false;
  function load() {
    if (loaded || !GA_MEASUREMENT_ID) return; loaded = true;
    window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    window.gtag('js', new Date()); window.gtag('config', GA_MEASUREMENT_ID, { anonymize_ip: true, allow_google_signals: false, allow_ad_personalization_signals: false });
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_MEASUREMENT_ID); document.head.appendChild(s);
  }
  function apply(c) {
    if (c && c.analytics) load();
    else { if (GA_MEASUREMENT_ID) window['ga-disable-' + GA_MEASUREMENT_ID] = true; deleteGaCookies(); }
  }
  // game events (level reached, deaths...) only go out when the player allowed analytics
  window.zTrack = function (name, params) { var c = read(); if (c && c.analytics && loaded && window.gtag) window.gtag('event', name, params || {}); };

  function close() { var e = document.getElementById('consent'); if (e) e.remove(); }
  function choose(analytics) { var c = { v: 1, analytics: !!analytics, ts: Date.now() }; write(c); close(); apply(c); if (analytics && GA_MEASUREMENT_ID && !loaded) load(); }
  function open() {
    if (document.getElementById('consent')) return;
    var d = document.createElement('div'); d.id = 'consent'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Cookie settings');
    d.innerHTML = '<b>Cookies &amp; analytics</b><br>Zombified would like to use analytics cookies, only so its developer can see how the game is played (for example which levels are too hard) and improve it. ' +
      'Your data is never sold and never used for ads. The game works exactly the same if you say no. See the <a href="privacy.html">Privacy Policy</a> and <a href="cookies.html">Cookie Policy</a>.' +
      '<div class="row"><button type="button" id="consent-yes">ALLOW ANALYTICS</button><button type="button" id="consent-no">NO THANKS</button></div>';
    document.body.appendChild(d);
    document.getElementById('consent-yes').onclick = function () { choose(true); };
    document.getElementById('consent-no').onclick = function () { choose(false); };
  }
  window.zConsentOpen = open;
  function init() {
    var c = read();
    // a browser that sends Global Privacy Control / Do Not Track is treated as "no" without asking
    if (!c && (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1')) { c = { v: 1, analytics: false, ts: Date.now(), auto: true }; write(c); }
    if (c) apply(c); else open();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
