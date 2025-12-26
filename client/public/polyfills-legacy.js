// Lightweight fallback polyfills loader for legacy Tizen browsers
// This file is intentionally small and simply loads polyfill.io with features we care about.
(function () {
  try {
    var s = document.createElement('script');
    s.src = 'https://polyfill.io/v3/polyfill.min.js?features=es6,es2015,Array.prototype.find,Array.prototype.includes,URL,fetch';
    s.onload = function () {
      console.info('[Homeflix] local polyfills-legacy loaded from polyfill.io');
    };
    s.onerror = function (e) {
      console.error('[Homeflix] local polyfills-legacy failed to load', e);
    };
    document.head.appendChild(s);
  } catch (e) {
    console.error('[Homeflix] polyfills-legacy loader failure', e);
  }
})();