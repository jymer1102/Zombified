// Device check. Zombified needs a keyboard and a mouse: on a phone, a tablet, a console or a TV it shows the message below instead of the game.
// This is a plain script (not a module) that runs before anything else loads, so the unsupported device does not even download the game.
(function () {
  var MESSAGE = 'Zombified needs a keyboard and mouse. Open it on a computer.';
  var mq = function (q) { try { return !!(window.matchMedia && matchMedia(q).matches); } catch (e) { return false; } };
  var ua = navigator.userAgent || '', uad = navigator.userAgentData;
  // phones, tablets, consoles, TVs and headsets announce themselves in the user agent
  var mobileUA = (uad && uad.mobile === true) || /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|PlayBook|BlackBerry|Opera Mini|IEMobile|Nintendo|PlayStation|Xbox|SMART-TV|SmartTV|Tizen|Web0S|WebOS|CrKey|AppleTV|Oculus|Quest/i.test(ua);
  // an iPad that asks for the "desktop site" looks like a Mac, but a Mac has no touch screen
  var ipadDesktop = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  // a touch screen is the only pointing device (no mouse or trackpad of any kind)
  var touchOnly = (mq('(pointer: coarse)') && !mq('(any-pointer: fine)')) || (mq('(hover: none)') && !mq('(any-hover: hover)'));
  var blocked = mobileUA || ipadDesktop || touchOnly;
  window.ZDevice = { message: MESSAGE, needsKeyboardMouse: blocked };
  if (!blocked) return;
  window.__ZOMBIFIED_NO_KBM = true;
  // do not fetch Three.js for a device that cannot play
  var drop = function () { var l = document.querySelectorAll('link[rel=modulepreload]'); for (var i = 0; i < l.length; i++) l[i].parentNode.removeChild(l[i]); };
  var show = function () {
    drop(); var t = document.getElementById('loadtext'), b = document.getElementById('loadbar'), l = document.getElementById('loading');
    if (l) l.classList.remove('hidden'); if (t) t.textContent = MESSAGE; if (b) b.style.display = 'none';
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
  drop();
})();
