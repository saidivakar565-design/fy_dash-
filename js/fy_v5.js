/* fy_dash v5 additive shell. 30 Nov 2026.
   Wraps existing panels. Does not change Fyers OAuth, tokens, or trading logic. */
(function () {
  "use strict";
  if (window.__fyv5) return;
  window.__fyv5 = 1;

  var SECTIONS = [
    { id: "overview", label: "Overview", title: "Operations Overview", crumb: "MCX app · synced with Market Radar", icon: "grid" },
    { id: "signals", label: "Signals", title: "Signals & scanner", crumb: "Matrix · DC20 retest · SHN v3.5 · Alerts", icon: "line" },
    { id: "markets", label: "Markets", title: "Markets", crumb: "Heat · Macro · Stocks · Rotation", icon: "circle" },
    { id: "live", label: "Live", title: "Live & research", crumb: "Connection · quotes · live table & research", icon: "bars" },
    { id: "calendar", label: "Calendar", title: "Calendar", crumb: "Economic events and pins · IST", icon: "cal" }
  ];
  var ICONS = {
    grid: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>',
    line: '<svg viewBox="0 0 24 24"><polyline points="4,16 9,10 13,14 20,6"/></svg>',
    circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/></svg>',
    bars: '<svg viewBox="0 0 24 24"><path d="M4 17V7M10 17V11M16 17V9M20 17V5"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>'
  };
  var HASH_MAP = {
    overview: "overview", commodities: "overview", "": "overview",
    signals: "signals", dc20: "signals", shn: "signals", alerts: "signals", screener: "signals",
    markets: "markets", heat: "markets", macro: "markets", stocks: "markets", rotation: "markets",
    live: "live",
    calendar: "calendar"
  };
  var RENDER_FOR = {
    overview: ["commodities"],
    signals: ["shn", "alerts", "dc20", "screener"],
    markets: ["heat", "macro", "stocks", "rotation"],
    live: ["live", "commodities"],
    calendar: ["calendar"]
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  function move(node, dest) {
    if (node && dest) dest.appendChild(node);
  }
  function fmt(n, d) {
    if (n == null || !isFinite(n)) return "—";
    d = d == null ? (Math.abs(n) >= 5000 ? 0 : 2) : d;
    try { return Number(n).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d > 0 ? Math.min(d, 2) : 0 }); }
    catch (e) { return String(n); }
  }
  function setHash(sec) {
    try {
      var next = location.pathname + location.search + "#" + sec;
      if (location.pathname + location.search + location.hash !== next) {
        history.replaceState(history.state, "", next);
      }
    } catch (e) {}
  }
  function currentSec() {
    var h = (location.hash || "").replace(/^#/, "").split("?")[0];
    if (h === "radar") return "overview";
    if (h === "roadmap") return "live";
    return HASH_MAP[h] || "overview";
  }
  function ensureRendered(sec) {
    var names = RENDER_FOR[sec] || [];
    names.forEach(function (t) {
      try {
        if (typeof rendered !== "undefined" && typeof RENDER !== "undefined" && !rendered[t] && RENDER[t]) {
          rendered[t] = true;
          RENDER[t]();
        }
      } catch (e) {}
    });
    try {
      var pane = $("fy-pane-" + sec);
      if (pane && window.Plotly) {
        pane.querySelectorAll(".js-plotly-plot").forEach(function (p) {
          try { Plotly.Plots.resize(p); } catch (e2) {}
        });
      }
    } catch (e) {}
  }
  function go(sec, ev) {
    if (ev) ev.preventDefault();
    if (!HASH_MAP[sec] && SECTIONS.every(function (s) { return s.id !== sec; })) sec = "overview";
    SECTIONS.forEach(function (s) {
      var pane = $("fy-pane-" + s.id);
      if (pane) pane.classList.toggle("on", s.id === sec);
      document.querySelectorAll('.fy-pill[data-sec="' + s.id + '"], .fy-dock button[data-sec="' + s.id + '"]').forEach(function (b) {
        b.classList.toggle("on", s.id === sec);
      });
    });
    var meta = SECTIONS.filter(function (s) { return s.id === sec; })[0];
    if (meta) {
      var t = $("fy-title"), c = $("fy-crumb");
      if (t) t.textContent = meta.title;
      if (c) c.textContent = meta.crumb;
    }
    setHash(sec);
    ensureRendered(sec);
    var body = document.querySelector(".fy-body");
    if (body) body.scrollTop = 0;
  }

  function fillDrawer() {
    var box = $("fy-drawer-body");
    if (!box) return;
    box.textContent = "";
    try {
      var r = window.FXV && FXV.open;
      if (!r) {
        box.appendChild(el("p", "miss", "Tap a Hub card to open a contract. Levels appear here from the live chart when they are available."));
        return;
      }
      var name = r.label || r.name || r.id || "Contract";
      var h = el("div");
      var t = el("h3", "", name);
      h.appendChild(t);
      var q = null;
      try { if (r.kind === "mcx" && typeof liveQuote === "function") q = liveQuote(r.key); } catch (e) {}
      var price = el("div", "n");
      if (q && q.ltp != null) {
        price.textContent = "₹" + fmt(q.ltp);
        var ch = el("div", (q.pct >= 0 ? "up" : "dn"));
        ch.textContent = (q.pct >= 0 ? "+" : "") + (q.pct != null ? Number(q.pct).toFixed(2) + "%" : "");
        h.appendChild(price); h.appendChild(ch);
      } else {
        price.textContent = "Waiting for a quote";
        h.appendChild(price);
      }
      box.appendChild(h);

      var grid = el("div", "fy-dgrid");
      var added = 0;
      function cell(k, v, cls) {
        if (v == null || v === "") return;
        var d = el("div", "fy-lv");
        d.appendChild(el("div", "k", k));
        var n = el("div", "n" + (cls ? " " + cls : ""), v);
        d.appendChild(n);
        grid.appendChild(d);
        added++;
      }
      var bars = FXV.bars;
      if (bars && typeof fxPivots === "function") {
        try {
          var pv = fxPivots(bars);
          var use = pv && (pv.back || pv.adv);
          if (use) {
            if (use.s1 != null) cell("Support S1", fmt(use.s1));
            if (use.r1 != null) cell("Resistance R1", fmt(use.r1));
            if (use.p != null) cell("Pivot", fmt(use.p));
          }
        } catch (e) {}
      }
      if (bars && typeof fxDcState === "function") {
        try {
          var n = (typeof fxInd === "function" && fxInd().dc && fxInd().dc.fast) ? fxInd().dc.fast : 20;
          var dc = fxDcState(bars, n);
          var lab = dc.st === 1 ? "Bull break" : dc.st === -1 ? "Bear break" : "No break";
          cell("DC" + n, lab, dc.st === 1 ? "up" : dc.st === -1 ? "dn" : "");
        } catch (e) {}
      }
      var atr = $("fxatr");
      if (atr && atr.textContent) cell("ATR / meta", atr.textContent.replace(/\s+/g, " ").trim().slice(0, 48));
      if (added) box.appendChild(grid);
      else box.appendChild(el("p", "miss", "Pivot and DC20 levels will show once candles have loaded."));

      var sigs = el("div", "fy-sigs");
      var biasEl = $("fxbias");
      if (biasEl && biasEl.textContent && /▲|▼|◆/.test(biasEl.textContent)) {
        var row = el("div", "fy-sig");
        row.appendChild(el("span", "", "Bias"));
        row.appendChild(el("span", "", biasEl.textContent.replace("Bias (Hull", "Hull").slice(0, 80)));
        sigs.appendChild(row);
      }
      if (sigs.childNodes.length) box.appendChild(sigs);
    } catch (e) {
      box.appendChild(el("p", "miss", "Drawer could not read this contract's levels."));
    }
  }

  function hookChart() {
    try {
      if (typeof fxOpen === "function" && !fxOpen.__fyv5) {
        var orig = fxOpen;
        window.fxOpen = function (id) {
          var out = orig.apply(this, arguments);
          setTimeout(fillDrawer, 80);
          setTimeout(fillDrawer, 700);
          return out;
        };
        window.fxOpen.__fyv5 = 1;
      }
      if (typeof fxClose === "function" && !fxClose.__fyv5) {
        var oc = fxClose;
        window.fxClose = function () {
          var out = oc.apply(this, arguments);
          fillDrawer();
          return out;
        };
        window.fxClose.__fyv5 = 1;
      }
      if (typeof fxPaintHead === "function" && !fxPaintHead.__fyv5) {
        var op = fxPaintHead;
        window.fxPaintHead = function () {
          var out = op.apply(this, arguments);
          fillDrawer();
          return out;
        };
        window.fxPaintHead.__fyv5 = 1;
      }
    } catch (e) {}
  }

  function hookChips() {
    var bar = $("fy-jumps");
    if (!bar) return;
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      var goTo = b.getAttribute("data-go");
      var mx = b.getAttribute("data-mx");
      var lay = b.getAttribute("data-lay");
      if (goTo) go(goTo, e);
      if (mx) {
        go("signals", e);
        var box = $("fxmx") || $("fxdr");
        if (mx === "dc20") box = $("fxdr");
        if (box) try { box.scrollIntoView({ block: "nearest" }); } catch (e2) {}
      }
      if (lay && typeof fxLay === "function") {
        try {
          var L = fxLay();
          if (Object.prototype.hasOwnProperty.call(L, lay)) {
            L[lay] = !L[lay];
            if (typeof lsSet === "function") lsSet("fx_lay", L);
            if (typeof fxLayPaint === "function") fxLayPaint();
            if (typeof fxDraw === "function") fxDraw();
          }
        } catch (e3) {}
      }
    });
  }

  function buildShell() {
    if ($("fy-app")) return;
    var html = document.documentElement;
    html.classList.add("fyv5");

    var stage = el("div", "fy-stage");
    stage.appendChild(el("div", "fy-edge"));
    var app = el("div", "fy-app");
    app.id = "fy-app";

    var top = el("header", "fy-top");
    var brand = el("div", "fy-brand");
    brand.innerHTML = '<span class="fy-mark">MCX</span><h1>COMMODITIES</h1>';
    top.appendChild(brand);
    SECTIONS.forEach(function (s) {
      var b = el("button", "fy-pill" + (s.id === "overview" ? " on" : ""));
      b.type = "button";
      b.setAttribute("data-sec", s.id);
      b.textContent = s.label;
      b.addEventListener("click", function (e) { go(s.id, e); });
      top.appendChild(b);
    });
    top.appendChild(el("div", "fy-sp"));
    var live = el("span", "fy-badge", "LIVE");
    live.id = "fy-livebadge";
    top.appendChild(live);
    var radar = el("a", "fy-link", "Market Radar");
    radar.href = "https://srv2165780.hstgr.cloud/radar/";
    radar.rel = "noopener";
    top.appendChild(radar);
    var classic = el("a", "fy-link", "Classic");
    classic.href = "classic.html";
    top.appendChild(classic);

    var head = el("div", "fy-head");
    head.innerHTML = '<h2 id="fy-title">Operations Overview</h2><div class="crumb" id="fy-crumb">MCX app · synced with Market Radar</div>';

    var body = el("div", "fy-body");
    var panes = {};
    SECTIONS.forEach(function (s) {
      var p = el("div", "fy-pane" + (s.id === "overview" ? " on" : ""));
      p.id = "fy-pane-" + s.id;
      panes[s.id] = p;
      body.appendChild(p);
    });

    /* Overview */
    var jumps = el("div", "fy-jump");
    jumps.id = "fy-jumps";
    [["signals", null, "Matrix"], ["signals", "dc20", "DC20 Retest"], ["signals", null, "SHN v3.5"],
     ["markets", null, "Heat map"], ["markets", null, "Macro"], ["calendar", null, "Calendar"], ["live", null, "Live feed"],
     [null, null, "DC20 layer", "dc20"], [null, null, "Zones", "zon"], [null, null, "Levels", "lev"]].forEach(function (row) {
      var b = el("button", "", row[2]);
      b.type = "button";
      if (row[0]) b.setAttribute("data-go", row[0]);
      if (row[1]) b.setAttribute("data-mx", row[1]);
      if (row[3]) b.setAttribute("data-lay", row[3]);
      jumps.appendChild(b);
    });
    panes.overview.appendChild(jumps);
    var qban = $("qbanner");
    if (qban) move(qban, panes.overview);
    var hub = $("fxhub");
    if (hub) move(hub, panes.overview);
    /* research charts stay out of Overview (#28 not in Need) */

    /* Signals — one SHN, one DC20 table, one matrix, original alerts */
    move($("fxmx"), panes.signals);
    move($("fxdr"), panes.signals);
    move($("tab-shn"), panes.signals);
    move($("tab-screener"), panes.signals);
    move($("tab-alerts"), panes.signals);
    var hid = $("tab-dc20");
    if (hid) hid.style.display = "none";

    /* Markets */
    move($("tab-heat"), panes.markets);
    move($("tab-macro"), panes.markets);
    move($("tab-stocks"), panes.markets);
    move($("tab-rotation"), panes.markets);

    /* Live: connection + quotes + MCX live table & research */
    move($("tab-live"), panes.live);
    move($("mcxpanel"), panes.live);
    var research = el("div");
    research.id = "fy-research";
    var rh = el("h2", "", "Live table & research");
    rh.style.cssText = "font-size:16px;margin:8px 0";
    research.appendChild(rh);
    research.appendChild(el("p", "fy-note", "OHLC / volume / OI and the global research charts that already ship with this app. The older standalone price-chart tab is not repeated here — use the Hub chart (tap a contract)."));
    var cc = $("ccards");
    if (cc) move(cc.closest(".grid") || cc, research);
    /* keep correlation + driver deep-dive as research, not a second dashboard */
    var rc = $("rcchart");
    if (rc) move(rc.closest(".panel") || rc, research);
    var dd = $("ddbody");
    if (dd) move(dd.closest(".panel") || dd, research);
    var oldChart = $("pchart");
    if (oldChart) {
      var op = oldChart.closest(".panel");
      if (op) op.style.display = "none";
    }
    panes.live.appendChild(research);

    /* Calendar */
    move($("tab-calendar"), panes.calendar);

    /* Radar is a link, not a second embed. Roadmap stays off the main path. */
    var radarTab = $("tab-radar");
    if (radarTab) radarTab.style.display = "none";
    var more = el("p", "fy-note");
    more.innerHTML = '<a href="https://srv2165780.hstgr.cloud/radar/" rel="noopener">Open Market Radar</a> · <a href="classic.html">Classic layout</a> · Roadmap is not on the main path.';
    panes.overview.appendChild(more);
    var road = $("tab-roadmap");
    if (road) road.style.display = "none";

    /* instrument drawer sits in the existing #fxc when it exists; also a parked copy in overview */
    var drawer = el("aside");
    drawer.id = "fy-drawer";
    drawer.innerHTML = "<h3>Instrument drawer</h3><div id=\"fy-drawer-body\"></div>";
    panes.overview.appendChild(drawer);
    fillDrawer();

    var dock = el("div", "fy-dock");
    dock.setAttribute("aria-label", "Sections");
    SECTIONS.forEach(function (s) {
      var b = el("button");
      b.type = "button";
      b.setAttribute("data-sec", s.id);
      b.setAttribute("aria-label", s.label);
      if (s.id === "overview") b.className = "on";
      b.innerHTML = ICONS[s.icon] || ICONS.grid;
      b.addEventListener("click", function (e) { go(s.id, e); });
      dock.appendChild(b);
    });

    app.appendChild(top);
    app.appendChild(head);
    app.appendChild(body);
    app.appendChild(dock);
    stage.appendChild(app);

    var wrapMain = document.querySelector("main");
    var parent = document.body;
    parent.insertBefore(stage, parent.firstChild);
    /* leftover nodes under body (except our stage, scripts, and #fxc chart modal) stay */
    hookChips();
    hookChart();
    parkDrawerInChart();
    go(currentSec());
    window.addEventListener("hashchange", function () {
      go(currentSec());
    });
    /* keep live badge text in sync if the original badge updates */
    try {
      var src = $("livebadgetxt");
      if (src) {
        var mo = new MutationObserver(function () {
          var t = (src.textContent || "LIVE").trim() || "LIVE";
          var b = $("fy-livebadge");
          if (b) b.textContent = t;
        });
        mo.observe(src, { childList: true, characterData: true, subtree: true });
        if ($("fy-livebadge") && src.textContent) $("fy-livebadge").textContent = src.textContent.trim() || "LIVE";
      }
    } catch (e) {}
  }

  function parkDrawerInChart() {
    try {
      var fxc = $("fxc"), drawer = $("fy-drawer");
      if (fxc && drawer && drawer.parentNode !== fxc) {
        fxc.appendChild(drawer);
      }
    } catch (e) {}
  }

  function start() {
    try {
      buildShell();
      hookChart();
      parkDrawerInChart();
    } catch (e) {
      try { console.warn("fy_v5 shell", e); } catch (e2) {}
    }
  }

  function boot() {
    start();
    [50, 200, 600, 1500, 4000].forEach(function (ms) {
      setTimeout(function () {
        try {
          if (!$("fy-app")) start();
          if ($("fxhub") && $("fxhub").parentNode && $("fxhub").parentNode.id !== "fy-pane-overview") {
            move($("fxhub"), $("fy-pane-overview"));
          }
          if ($("fy-pane-signals")) {
            move($("fxmx"), $("fy-pane-signals"));
            move($("fxdr"), $("fy-pane-signals"));
          }
          hookChart();
          parkDrawerInChart();
        } catch (e) {}
      }, ms);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
