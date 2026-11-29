/* Concept pricing page: individual/firm tabs and the firm price calculator.
   Firm pricing: $4,500 leadership, then $1,250 per broker up front ($250 training + $1,000 custom AI),
   and $250 per broker a month with a $1,500 monthly minimum. Minimum 6 brokers. */
(function () {
  var tabs = document.querySelectorAll('.rh-tab');
  var panels = { individual: document.getElementById('panel-individual'), firm: document.getElementById('panel-firm') };
  function show(which) {
    ['individual', 'firm'].forEach(function (k) {
      var on = k === which;
      document.getElementById('tab-' + k).setAttribute('aria-selected', on ? 'true' : 'false');
      panels[k].hidden = !on;
    });
    try { history.replaceState(null, '', '#' + which); } catch (e) {}
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.id.replace('tab-', '')); }); });
  show(location.hash === '#firm' || location.hash === '#commercial' ? 'firm' : 'individual');
  if (location.hash === '#commercial') { setTimeout(function () { var el = document.getElementById('commercial'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300); }
  window.addEventListener('hashchange', function () { if (location.hash === '#firm' || location.hash === '#individual') show(location.hash.slice(1)); else if (location.hash === '#commercial') show('firm'); });

  var range = document.getElementById('brokers');
  if (!range) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fmt = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var els = { n: document.getElementById('n-out'), up: document.getElementById('up-out'), mo: document.getElementById('mo-out'), p2: document.getElementById('p2'), p3: document.getElementById('p3'), p4: document.getElementById('p4'), big: document.getElementById('big-note') };
  var cur = { up: 12000, mo: 1500 };
  function tween(el, from, to) {
    if (reduce) { el.textContent = fmt(to); return; }
    var t0 = null;
    function step(t) { if (t0 === null) t0 = t; var p = Math.min((t - t0) / 350, 1), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }
  function bump(el) { el.classList.remove('rh-bump'); void el.offsetWidth; el.classList.add('rh-bump'); }
  function update() {
    var n = parseInt(range.value, 10);
    var up = 4500 + 1250 * n, mo = Math.max(1500, 250 * n);
    els.n.textContent = n + (n >= 50 ? '+' : '');
    document.querySelectorAll('.rh-math .n').forEach(function (i) { i.textContent = n; });
    els.p2.textContent = fmt(250 * n); els.p3.textContent = fmt(1000 * n); els.p4.textContent = fmt(mo);
    tween(els.up, cur.up, up); tween(els.mo, cur.mo, mo);
    cur.up = up; cur.mo = mo;
    els.big.hidden = n < 50;
    bump(els.n);
    range.setAttribute('aria-valuetext', n + ' brokers, ' + fmt(up) + ' up front, then ' + fmt(mo) + ' a month');
  }
  range.addEventListener('input', update);
  update();
})();
