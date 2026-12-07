/* NAI x TEG program pages. Scroll reveals, count-ups, the firm-size calculator, the greeting and the booking embed. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }

  /* Count-ups: <span data-count="4480000" data-fmt="money|million|int"> */
  function fmt(el, v) {
    var f = el.getAttribute("data-fmt");
    if (f === "million") return "$" + (v / 1e6).toFixed(2) + "M";
    if (f === "int") return Math.round(v).toLocaleString("en-US");
    return money(v);
  }
  function countUp(el) {
    var to = parseFloat(el.getAttribute("data-count"));
    if (isNaN(to)) return;
    if (reduce) { el.textContent = fmt(el, to); return; }
    var start = null, dur = 1400;
    function tick(t) {
      if (start === null) start = t;
      var p = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - p, 3);
      if (!el.hasAttribute("data-count")) return;
      el.textContent = fmt(el, to * e);
      if (p < 1) requestAnimationFrame(tick); else el.textContent = fmt(el, to);
    }
    requestAnimationFrame(tick);
  }

  /* Reveal each section once, when about a third of it is on screen */
  var secs = document.querySelectorAll(".nai section");
  function play(s) {
    if (s.classList.contains("in")) return;
    s.classList.add("in");
    var delay = parseInt(s.getAttribute("data-count-delay") || "0", 10);
    var els = s.querySelectorAll("[data-count]");
    setTimeout(function () { for (var i = 0; i < els.length; i++) countUp(els[i]); }, delay || (s.querySelector(".bov") ? 2400 : 400));
  }
  if (!("IntersectionObserver" in window) || reduce) {
    for (var i = 0; i < secs.length; i++) { secs[i].classList.add("in"); }
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { play(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.18 });
    for (var j = 0; j < secs.length; j++) io.observe(secs[j]);
  }

  /* Firm-size calculator (member page). Prices are the current member prices. */
  var range = document.getElementById("calc-range");
  if (range) {
    var $ = function (id) { return document.getElementById(id); };
    var FOUNDATION = 5400, MODULE = 1250;
    var calc = function () {
      var n = parseInt(range.value, 10) || 15;
      var monthly = n < 10 ? Math.max(300, n * 100) : 1000 + (n - 10) * 100;
      var mods = n * MODULE, sup = monthly * 12, year1 = FOUNDATION + mods + sup;
      $("calc-n").firstChild.nodeValue = n;
      $("calc-n-s").textContent = n === 1 ? "person" : "people";
      $("o-year1").removeAttribute("data-count"); $("o-year1").textContent = money(year1);
      $("o-ongoing").textContent = money(sup);
      $("o-found").textContent = money(FOUNDATION);
      $("o-mods").textContent = money(mods);
      $("o-mods-l").textContent = n + (n === 1 ? " module" : " modules");
      $("o-sup").textContent = money(sup);
      $("o-plan").textContent = n < 10 ? "Essential support, 12 months" : "Firm Support, 12 months";
      $("o-mo").textContent = money(monthly) + " a month";
      var hours = n * 50;
      if ($("r-hours")) {
        $("r-hours").removeAttribute("data-count"); $("r-hours").textContent = hours.toLocaleString("en-US");
        $("r-value").textContent = money(hours * 100);
        $("r-n").textContent = n;
        [25000, 50000, 100000].forEach(function (d) {
          $("r-y1-" + d).textContent = Math.max(1, Math.ceil(year1 / d));
          $("r-y2-" + d).textContent = Math.max(1, Math.ceil(sup / d));
        });
        $("r-cost").textContent = money(year1);
        $("r-cost2").textContent = money(sup);
      }
      range.setAttribute("aria-valuetext", n + " people");
    };
    range.addEventListener("input", calc);
    calc();
  }

  /* Personal greeting on the founding page: ?firm=Acme%20Realty. Text only, short, plain characters. */
  var g = document.getElementById("greet");
  if (g) {
    try {
      var firm = (new URLSearchParams(location.search).get("firm") || "").replace(/[^A-Za-z0-9 &.,'\-]/g, "").trim().slice(0, 60);
      if (firm) g.textContent = "An invitation to " + firm;
    } catch (e) {}
  }

  /* HubSpot booking embed loads only when the visitor nears it */
  var box = document.querySelector(".meetings-iframe-container");
  if (box) {
    var loaded = false;
    var load = function () {
      if (loaded) return; loaded = true;
      var s = document.createElement("script");
      s.src = "https://static.hsappstatic.net/MeetingsEmbed/ex/MeetingsEmbedCode.js";
      s.async = true; document.body.appendChild(s);
    };
    if (location.hash === "#book" || !("IntersectionObserver" in window)) load();
    else new IntersectionObserver(function (e, o) { if (e[0].isIntersecting) { o.disconnect(); load(); } }, { rootMargin: "1200px 0px" }).observe(box);
  }
  window.addEventListener("message", function (e) {
    if (!e.data || !e.data.meetingBookSucceeded) return;
    try { if (window.clarity) window.clarity("event", document.body.getAttribute("data-page") + "_call_booked"); } catch (err) {}
  });
})();
