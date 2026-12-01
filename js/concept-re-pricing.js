/* Concept "how it works" page: firm and individual tabs. */
(function () {
  var panels = { firm: document.getElementById('panel-firm'), individual: document.getElementById('panel-individual') };
  if (!panels.firm || !panels.individual) return;
  function show(which) {
    ['firm', 'individual'].forEach(function (k) {
      var on = k === which;
      document.getElementById('tab-' + k).setAttribute('aria-selected', on ? 'true' : 'false');
      panels[k].hidden = !on;
    });
    try { history.replaceState(null, '', '#' + which); } catch (e) {}
  }
  document.querySelectorAll('.rh-tab').forEach(function (t) { t.addEventListener('click', function () { show(t.id.replace('tab-', '')); }); });
  show(location.hash === '#individual' ? 'individual' : 'firm');
  window.addEventListener('hashchange', function () { if (location.hash === '#firm' || location.hash === '#individual') show(location.hash.slice(1)); });
})();
