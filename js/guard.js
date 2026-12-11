// Embedding guard: Zombified may only be framed on a site that has written permission (email dev@jymer1102.com).
// To approve a site, add its origin to ALLOWED below, e.g. 'https://partner.example'.
// Note: this is a deterrent, not a lock. GitHub Pages cannot send X-Frame-Options / CSP headers; the Terms of Use are what actually forbid unapproved embedding.
(function () {
  var ALLOWED = [];
  if (window.top === window.self) return;
  var anc = [];
  try { anc = Array.prototype.slice.call(location.ancestorOrigins || []); } catch (e) { /* ignore */ }
  var ref = ''; try { ref = document.referrer ? new URL(document.referrer).origin : ''; } catch (e) { /* ignore */ }
  var ok = ALLOWED.some(function (o) { return anc.indexOf(o) !== -1 || ref === o; });
  if (ok) return;
  window.__ZOMBIFIED_BLOCKED = true;
  try { window.stop(); } catch (e) { /* ignore */ }
  document.documentElement.innerHTML = '<head><meta charset="utf-8"><title>Zombified</title></head><body style="margin:0;background:#0a0505;color:#e6e1d4;font:20px/1.6 Segoe UI,Arial,sans-serif;display:grid;place-items:center;height:100vh;text-align:center;padding:20px">' +
    '<div><h1 style="font:700 48px Impact,sans-serif;color:#c01818;margin:0 0 10px">ZOMBIFIED</h1>Embedding or reusing this game requires permission from jymer1102 LLC.<br>Email <a style="color:#ff6a50" href="mailto:dev@jymer1102.com">dev@jymer1102.com</a> to ask.<br><br>' +
    '<a style="color:#ffd27a" target="_top" href="https://zombified.jymer1102.com/">Play it here: zombified.jymer1102.com</a></div></body>';
})();
