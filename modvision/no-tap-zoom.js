// No zoom on a tap. The page zoomed in by itself two ways on a phone: a double tap on anything
// but a button (text, a panel, the page background), and iOS zooming in on any text field under
// 16px the moment it takes focus. touch-action:manipulation on <html> switches double-tap zoom
// off everywhere (it applies to every element under it) without taking away scrolling or pinch;
// while a field has focus the scale is capped where it already is, then let go after blur.
// Two fingers landing on a control (a chord with two thumbs) are not read as a pinch. Pinch on
// text and pictures still zooms: on a phone that is the way to bigger type. mõdRïff does the same.
(function () {
  var html = document.documentElement;
  html.style.touchAction = 'manipulation';
  var meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  var base = meta.getAttribute('content') || '', timer = 0;
  var FIELD = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])' +
    ':not([type=submit]):not([type=reset]):not([type=color]):not([type=file]),select,textarea,[contenteditable]:not([contenteditable=false])';
  function isField(t) { return !!(t && t.closest && t.closest(FIELD)); }
  document.addEventListener('focusin', function (e) {
    if (!isField(e.target)) return;
    clearTimeout(timer);
    var s = (window.visualViewport && window.visualViewport.scale) || 1;
    meta.setAttribute('content', base + ', maximum-scale=' + Math.max(1, s).toFixed(3));
  });
  document.addEventListener('focusout', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { if (!isField(document.activeElement)) meta.setAttribute('content', base); }, 250);
  });
  var CONTROL = 'button,input,select,textarea,label,summary,[onclick],[role=button],[role=slider],[role=tab],[draggable=true]';
  ['gesturestart', 'gesturechange'].forEach(function (n) {
    document.addEventListener(n, function (e) {
      // Already zoomed in: let it through anywhere, or a screen full of controls has no way back out.
      if (window.visualViewport && window.visualViewport.scale > 1.01) return;
      var t = e.target;
      if (t && t.closest && t.closest(CONTROL)) e.preventDefault();
    }, { passive: false });
  });
})();
