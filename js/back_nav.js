/* Chart v7 Part 4 (12 Dec 2026): round "<-" back buttons in the MCX app's own frame. Read-only, no data calls of its own.
   - Classic screen (classic.html): a round <- at top left goes Home (index.html). The phone back gesture does the same,
     also when Classic was opened directly (a guard history entry is added; popping it goes Home).
   - Market Radar screen: the top "Market Radar" link now opens an in-app screen (#mr) holding the app's own Radar
     summary (RENDER.radar, the read-only VPS feed), with a round <- at top left. <- or the back gesture returns Home.
     "Open full Market Radar" still opens the VPS page exactly as before (that page is not changed and cannot be framed).
   Undo: remove the one <script src="js/back_nav.js"> line from index.html and classic.html. */
(function () {
  "use strict";
  if (window.__backnav) return;
  window.__backnav = 1;
  var HOME = "index.html";
  var RADAR_URL = "https://srv2165780.hstgr.cloud/radar/";
  var isClassic = /\/classic(\.html)?$/i.test(location.pathname);

  function css() {
    if (document.getElementById("bn-css")) return;
    var s = document.createElement("style");
    s.id = "bn-css";
    s.textContent =
      ".bn-back{position:fixed;z-index:2147483000;top:calc(env(safe-area-inset-top,0px) + 8px);left:8px;width:40px;height:40px;" +
      "border-radius:50%;border:1.5px solid #FFC72C;background:#0b0b0b;color:#FFC72C;font:700 22px/1 system-ui,sans-serif;" +
      "display:flex;align-items:center;justify-content:center;padding:0 0 2px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.55);" +
      "-webkit-tap-highlight-color:transparent;touch-action:manipulation}" +
      ".bn-back:active{background:#FFC72C;color:#0b0b0b}" +
      "body.bn-classic{padding-top:calc(env(safe-area-inset-top,0px) + 54px)!important}" +
      "#bn-mr{position:fixed;inset:0;z-index:2147482000;background:#0b0b0b;color:#eee;display:none;flex-direction:column}" +
      "#bn-mr.on{display:flex}" +
      "#bn-mr .bn-hd{flex:none;display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 8px) 12px 8px 58px;" +
      "min-height:56px;border-bottom:1px solid #2a2410}" +
      "#bn-mr .bn-hd h2{margin:0;font:700 17px/1.2 system-ui,sans-serif;color:#FFC72C;flex:1}" +
      "#bn-mr .bn-hd a{color:#0b0b0b;background:#FFC72C;border-radius:999px;padding:7px 12px;font:600 13px system-ui,sans-serif;text-decoration:none;white-space:nowrap}" +
      "#bn-mr .bn-bd{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:10px 10px calc(16px + env(safe-area-inset-bottom,0px))}" +
      "#bn-mr .bn-bd #tab-radar{display:block!important}" +
      "#bn-mr .bn-note{color:#9a8a4a;font:12px/1.4 system-ui,sans-serif;margin:10px 2px 0}";
    document.head.appendChild(s);
  }

  function btn(label, onclick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "bn-back";
    b.setAttribute("aria-label", label);
    b.title = label;
    b.textContent = "←";
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); onclick(); });
    return b;
  }

  /* ---------------- Classic ---------------- */
  function classic() {
    css();
    document.body.classList.add("bn-classic");
    var b = btn("Back to Home", goHome);
    b.id = "bn-back-classic";
    document.body.appendChild(b);
    /* back gesture: a guard entry. Popping it (state bn:home) goes Home. The chart modal's own {fxc} entries are left alone. */
    try {
      if (!(history.state && history.state.bn)) {
        history.replaceState({ bn: "home" }, "", location.href);
        history.pushState({ bn: "classic" }, "", location.href);
      }
    } catch (e) {}
    window.addEventListener("popstate", function (e) {
      if (e.state && e.state.bn === "home") goHome();
    });
  }
  function goHome() { location.replace(HOME); }

  /* ---------------- Market Radar screen (Home page only) ---------------- */
  var MR = null, parkFrom = null, parkNext = null;
  function mrBuild() {
    if (MR) return MR;
    css();
    MR = document.createElement("div");
    MR.id = "bn-mr";
    MR.setAttribute("role", "dialog");
    MR.setAttribute("aria-label", "Market Radar");
    MR.innerHTML = '<div class="bn-hd"><h2>Market Radar</h2><a href="' + RADAR_URL + '" rel="noopener" id="bn-mr-full">Open full Market Radar ↗</a></div>' +
      '<div class="bn-bd" id="bn-mr-bd"></div>';
    var b = btn("Back to Home", mrBack);
    b.id = "bn-back-radar";
    MR.appendChild(b);
    document.body.appendChild(MR);
    return MR;
  }
  function mrOpen(push) {
    mrBuild();
    var bd = document.getElementById("bn-mr-bd"), tab = document.getElementById("tab-radar");
    if (tab && tab.parentNode !== bd) {
      parkFrom = tab.parentNode; parkNext = tab.nextSibling;
      bd.appendChild(tab);
      if (!document.getElementById("bn-mr-note")) {
        var n = document.createElement("p");
        n.className = "bn-note"; n.id = "bn-mr-note";
        n.textContent = "Read-only summary from Market Radar on the VPS. The full page opens with the button above (its own login). No orders from here.";
        bd.appendChild(n);
      }
    } else if (!tab) {
      bd.innerHTML = '<p class="bn-note">The Radar summary is not part of this page. Use "Open full Market Radar".</p>';
    }
    try {
      if (typeof RENDER !== "undefined" && RENDER.radar) {
        if (typeof rendered !== "undefined") { if (!rendered.radar) { rendered.radar = true; RENDER.radar(); } else if (typeof loadRadar === "function") loadRadar(); }
        else RENDER.radar();
      }
    } catch (e) {}
    MR.classList.add("on");
    document.documentElement.style.overflow = "hidden";
    if (push) { try { history.pushState({ bn: "mr" }, "", location.pathname + location.search + "#mr"); } catch (e) {} }
  }
  function mrClose() {
    if (!MR) return;
    MR.classList.remove("on");
    document.documentElement.style.overflow = "";
    var tab = document.getElementById("tab-radar");
    if (tab && parkFrom) { parkFrom.insertBefore(tab, parkNext && parkNext.parentNode === parkFrom ? parkNext : null); tab.style.display = "none"; }
  }
  function mrBack() {
    if (history.state && history.state.bn === "mr") history.back();   /* popstate closes it */
    else { mrClose(); try { history.replaceState(null, "", location.pathname + location.search + "#overview"); } catch (e) {} }
  }
  function home() {
    /* the shell's "Market Radar" links open the in-app screen; the full page stays one tap away inside it */
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a") : null;
      if (!a || a.id === "bn-mr-full" || (MR && MR.contains(a))) return;
      if (a.href && a.href.indexOf(RADAR_URL) === 0 && /Market Radar/i.test(a.textContent || "")) {
        e.preventDefault();
        mrOpen(true);
      }
    }, true);
    window.addEventListener("popstate", function () {
      if (MR && MR.classList.contains("on") && !(history.state && history.state.bn === "mr")) mrClose();
    });
    window.addEventListener("hashchange", function () {
      if (location.hash === "#mr") mrOpen(false); else if (MR && MR.classList.contains("on")) mrClose();
    });
    if (location.hash === "#mr") setTimeout(function () { mrOpen(false); }, 600);
  }

  function boot() { if (isClassic) classic(); else home(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
