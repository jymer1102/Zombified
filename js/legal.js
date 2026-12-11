// Shared by every page: keeps the copyright year current (it changes by itself every January 1st) and wires the "Cookie settings" links.
(function () {
  var y = String(new Date().getFullYear());
  document.querySelectorAll('[data-year]').forEach(function (e) { e.textContent = y; });
  document.querySelectorAll('[data-cookie-settings]').forEach(function (a) { a.addEventListener('click', function (ev) { ev.preventDefault(); if (window.zConsentOpen) window.zConsentOpen(); }); });
})();
