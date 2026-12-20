/* App Finder phone fix (19 Nov 2026). Added at upload time by the old laptop.
   On My apps, Ask and All apps the stats cards move below the page's own content,
   so each page starts with its plain line and then its own detail. Top picks is unchanged. */
(function () {
  var MOVE = { mine: 1, ask: 1, items: 1 };
  var home = null;                       // where the cards normally sit
  function place() {
    var strip = document.getElementById('strip'), main = document.getElementById('main');
    if (!strip || !main) return;
    if (!home) home = strip.nextSibling;
    var page = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || document.documentElement.getAttribute('data-view') || '';
    var other = !!MOVE[page];
    document.documentElement.setAttribute('data-afpage', other ? 'other' : 'top');
    var bar = document.getElementById('bar');
    if (other) { main.parentNode.insertBefore(strip, main.nextSibling); if (bar) main.parentNode.insertBefore(bar, strip.nextSibling); }
    else { main.parentNode.insertBefore(strip, home); if (bar) main.parentNode.insertBefore(bar, strip.nextSibling); }
  }
  function dock() {                       // 15 Dec: Get the app sits in the top bar, so it never covers the page
    var g = document.getElementById('getapp'), phone = window.matchMedia('(max-width:940px)').matches;
    var t = document.querySelector(window.innerWidth < 701 ? '.foot' : phone ? '.tabs' : 'header.top .tools');
    if (!g || !t || g.parentNode === t) return;
    g.removeAttribute('style');
    if (phone) t.appendChild(g); else t.insertBefore(g, t.firstChild);
  }
  window.addEventListener('hashchange', place);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dock); else dock();
  window.addEventListener('resize', dock);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place); else place();
})();
