/* Rotation map: laptop-style sector bubble chart + official NSE sector stocks.
   Mounts inside #tab-rotation as a "Rotation map" sub-tab. Does not touch the
   existing RRG / ranking DOM (#rrg, #ranktbl). Failures stay inside try/catch. */
(function () {
  "use strict";
  try {
    var DATA_URL = "data/sector_rotation.json";
    var LS_PANE = "fy_rotmap_pane";
    var CSS = [
      ".rotmap-subs{display:flex;gap:0;overflow-x:auto;margin:0 0 10px;border-bottom:1px solid var(--grid);scrollbar-width:none}",
      ".rotmap-subs button{flex:0 0 auto;background:none;border:none;color:var(--muted);padding:8px 12px;font-size:13.5px;font-weight:600;border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap}",
      ".rotmap-subs button.on{color:var(--txt);border-bottom-color:var(--acc)}",
      ".rotmap-head{background:#1f6feb;color:#fff;border-radius:8px;padding:10px 12px;margin:0 0 10px;display:flex;justify-content:space-between;gap:8px;align-items:flex-start}",
      ".rotmap-head h2{margin:0;font-size:16px;font-weight:800;color:#fff}",
      ".rotmap-head p{margin:3px 0 0;font-size:11.5px;line-height:1.4;color:#e6edf3;opacity:.95}",
      ".rotmap-badge{flex:0 0 auto;border:1px solid #e3b341;color:#e3b341;border-radius:999px;padding:3px 8px;font-size:10.5px;font-weight:700;background:#0d1117}",
      ".rotmap-note{background:#2a1d0b;border:1px solid #6b4f12;color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:12px;line-height:1.45;margin:0 0 10px}",
      ".rotmap-note.stale{background:#3d1416;border-color:var(--red)}",
      ".rotmap-chips{margin:0 0 4px}",
      ".rotmap-hint{color:var(--muted);font-size:11.5px;margin:0 0 8px}",
      ".rotmap-panel{background:var(--panel);border:1px solid var(--grid);border-radius:10px;padding:12px 12px;margin-top:12px;min-width:0}",
      ".rotmap-panel h3{font-size:14.5px;margin:0 0 6px}",
      ".rotmap-chart{width:100%;touch-action:pinch-zoom;overflow:auto;background:#0d1117;border:1px solid var(--grid);border-radius:8px}",
      ".rotmap-chart svg{display:block;width:100%;height:auto;-webkit-user-select:none;user-select:none}",
      ".rotmap-chart .tick{fill:var(--muted);font-size:9px}",
      ".rotmap-chart .col{fill:var(--muted);font-size:8.5px;letter-spacing:.3px}",
      ".rotmap-chart .blab{fill:var(--txt);font-size:10px;font-weight:700}",
      ".rotmap-chart .bpct{font-size:9.5px;font-weight:700}",
      ".rotmap-chart .bpct.up{fill:var(--green)}.rotmap-chart .bpct.dn{fill:var(--red)}",
      ".rotmap-chart .nlab{fill:#fff;font-size:9px;font-weight:700}",
      ".rotmap-tip{position:absolute;z-index:8;background:#161b22;border:1px solid var(--grid);border-radius:6px;padding:6px 8px;font-size:12px;pointer-events:none;box-shadow:0 2px 8px #0008;max-width:200px}",
      ".rotmap-ll{font-size:12.5px;line-height:1.5;color:var(--txt)}",
      ".rotmap-ll b{display:inline-block;min-width:64px;color:var(--muted);font-weight:700}",
      ".rotmap-rank{width:100%;border-collapse:collapse;font-size:13px}",
      ".rotmap-rank td{padding:6px 0;border-bottom:1px solid var(--grid)}",
      ".rotmap-rank td:last-child{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}",
      ".rotmap-rank tr.gap td{border-bottom:none;color:var(--muted);text-align:center;padding:2px 0;font-size:11px}",
      ".rotmap-rsec{font-size:10.5px;letter-spacing:.4px;text-transform:uppercase;color:var(--muted);margin:10px 0 4px;font-weight:700}",
      ".rotmap-rrow{padding:8px 0;border-bottom:1px solid var(--grid)}",
      ".rotmap-rrow b{font-size:13.5px}",
      ".rotmap-rmeta,.rotmap-rnote{display:block;color:var(--muted);font-size:12px;margin-top:2px}",
      ".rotmap-tag{display:inline-block;font-size:10px;font-weight:800;letter-spacing:.3px;border-radius:4px;padding:1px 6px;margin-right:6px;vertical-align:middle}",
      ".rotmap-tag.go{background:#3d1416;color:#ff7b72;border:1px solid var(--red)}",
      ".rotmap-tag.ready{background:#12233a;color:var(--acc);border:1px solid var(--acc)}",
      ".rotmap-tag.open{background:#12301a;color:var(--green);border:1px solid var(--green)}",
      ".rotmap-ix{width:100%;border-collapse:collapse}",
      ".rotmap-ix-row{display:flex;align-items:center;gap:8px;width:100%;background:none;border:none;color:var(--txt);padding:9px 4px;border-top:1px solid var(--grid);cursor:pointer;text-align:left;font:inherit}",
      ".rotmap-ix-row .nm{flex:1;font-weight:700;font-size:13px}",
      ".rotmap-ix-row .cnt{color:var(--muted);font-size:11.5px}",
      ".rotmap-ix-row .pc{font-weight:700;font-variant-numeric:tabular-nums;min-width:64px;text-align:right}",
      ".rotmap-ix-row .chev{color:var(--muted);width:12px}",
      ".rotmap-ix-row.open{background:var(--panel2);border-left:3px solid #1f6feb;padding-left:8px}",
      ".rotmap-members{width:100%;border-collapse:collapse;font-size:12.5px;margin:0 0 8px}",
      ".rotmap-members th{text-align:left;color:var(--muted);font-weight:600;font-size:11px;padding:4px 6px;border-bottom:1px solid var(--grid)}",
      ".rotmap-members td{padding:5px 6px;border-bottom:1px solid #21262d}",
      ".rotmap-members td.r{text-align:right;font-variant-numeric:tabular-nums}",
      ".rotmap-khead{font-size:11px;color:var(--muted);margin:10px 0 2px}",
      ".rotmap-foot{color:var(--muted);font-size:11px;line-height:1.45;margin-top:12px}",      ".rotmap-err{color:var(--red);font-size:13px;padding:8px 0}",
      "@media (orientation: landscape) and (max-height: 500px){.rotmap-note{display:none}.rotmap-head{padding:6px 10px;margin-bottom:6px}.rotmap-head p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rotmap-hint{display:none}.rotmap-panel{margin-top:8px;padding:8px}}"
    ].join("");

    function $(id) { return document.getElementById(id); }
    function pc(v) {
      if (v == null || v !== v) return "–";
      var n = Number(v);
      return (n > 0 ? "+" : "") + n.toFixed(2) + "%";
    }
    function cls(v) { return (v == null || v !== v) ? "" : (v >= 0 ? "up" : "dn"); }
    function inr(v) {
      if (v == null || v !== v) return "–";
      var n = Number(v), abs = Math.abs(n), d = abs >= 100 ? 1 : 2;
      return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
    }
    function esc(s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
      });
    }

    function injectCss() {
      if ($("rotmap-css")) return;
      var s = document.createElement("style");
      s.id = "rotmap-css";
      s.textContent = CSS;
      document.head.appendChild(s);
    }

    function bubbleSvg(data, range, width, height) {
      var secs = (data.sectors || []).map(function (s) {
        return { name: s.name, group: s.group, v: (s.chg || {})[range], size: s.size || 0 };
      }).filter(function (s) { return s.v != null; });
      var nifty = ((data.nifty || {}).chg || {})[range] || 0;
      var groups = data.groups || [];
      var vs = secs.map(function (s) { return s.v; }).concat([nifty, 0]);
      var ymin = Math.floor(Math.min.apply(null, vs) - 0.4);
      var ymax = Math.ceil(Math.max.apply(null, vs) + 0.4);
      if (ymax === ymin) ymax = ymin + 2;
      var padL = width < 500 ? 52 : 52, padR = width < 500 ? 12 : 16, padT = 18, padB = 32;
      var iw = width - padL - padR, ih = height - padT - padB;
      function y(v) { return padT + (ymax - v) / (ymax - ymin) * ih; }
      var sizes = secs.map(function (s) { return s.size || 0; });
      var smin = Math.min.apply(null, sizes), smax = Math.max.apply(null, sizes);
      function rad(s) {
        var t = (smax > smin) ? ((s.size || 0) - smin) / (smax - smin) : 0.5;
        return width < 500 ? (10 + t * 16) : (12 + t * 22);
      }
      var ranked = secs.slice().sort(function (a, b) { return (b.v || 0) - (a.v || 0); });
      var must = {};
      ranked.slice(0, 5).concat(ranked.slice(-5)).forEach(function (s) { must[s.name] = 1; });
      var parts = [];
      function tick(gv, zero) {
        var yy = y(gv);
        parts.push('<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + yy.toFixed(1) + '" stroke="' + (zero ? "#3a4554" : "#30363d") + '" stroke-width="' + (zero ? "1.2" : "1") + '"/>');
        parts.push('<text x="' + (padL - 6) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" class="tick">' + (gv > 0 ? "+" : "") + gv + '%</text>');
      }
      for (var gv = Math.floor(ymin); gv <= Math.ceil(ymax); gv++) {
        if (gv === 0) continue;
        tick(gv, false);
      }
      if (ymin < 0 && ymax > 0) tick(0, true);
      var ny = y(nifty);
      parts.push('<line x1="' + padL + '" y1="' + ny.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + ny.toFixed(1) + '" stroke="#1f6feb" stroke-width="2"/>');
      if (width < 500) {
        parts.push('<rect x="' + (padL + 4) + '" y="' + (padT + 2) + '" width="78" height="15" rx="2" fill="#1f6feb"/>');
        parts.push('<text x="' + (padL + 43) + '" y="' + (padT + 13) + '" text-anchor="middle" class="nlab">NIFTY ' + pc(nifty) + "</text>");
      } else {
        parts.push('<rect x="' + padL + '" y="' + (ny - 8).toFixed(1) + '" width="74" height="15" rx="2" fill="#1f6feb"/>');
        parts.push('<text x="' + (padL + 37) + '" y="' + (ny + 3).toFixed(1) + '" text-anchor="middle" class="nlab">NIFTY ' + pc(nifty) + "</text>");
      }
      var ncol = groups.length || 1, colW = iw / ncol;
      var shortCols = ["TECH", "FIN", "HEALTH", "CONS", "COMM", "INDL"];
      groups.forEach(function (g, i) {
        var cx = padL + (i + 0.5) * colW;
        var lab = width < 500 ? (shortCols[i] || g) : g.toUpperCase();
        parts.push('<text x="' + cx.toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" class="col">' + esc(lab) + "</text>");
      });
      var placed = [];
      secs.forEach(function (s) {
        var gi = groups.indexOf(s.group); if (gi < 0) gi = 0;
        var r = rad(s), cx = padL + (gi + 0.5) * colW, cy = y(s.v);
        placed.forEach(function (p) {
          if (Math.abs(p.cx - cx) < colW * 0.8 && Math.abs(p.cy - cy) < (p.r + r) * 0.9) {
            cx += gi < ncol / 2 ? 12 : -12;
          }
        });
        placed.push({ cx: cx, cy: cy, r: r, s: s, gi: gi });
      });
      placed.forEach(function (p) {
        var s = p.s, cx = p.cx, cy = p.cy, r = p.r, gi = p.gi;
        var up = (s.v || 0) >= 0;
        var fill = up ? "#1a7f37" : "#b62324";
        var stroke = up ? "#3fb950" : "#f85149";
        parts.push('<circle class="rot-bub" data-name="' + esc(s.name) + '" data-v="' + s.v + '" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5"/>');
        if (!must[s.name]) return;
        var shortMap = { "Fin Services": "Fin Svcs", "Cons Durables": "Cons Dur.", "Cap Markets": "Cap Mkts" };
        var short = shortMap[s.name] || s.name;
        if (width < 500 && s.name === "Railways") short = "Rails";
        if (width < 500 && s.name === "Chemicals") short = "Chem";
        var estW = 6.2 * short.length;
        var goingRight = gi < ncol / 2, yoff = 0, placeAbove = false;
        if (s.name === "Metal") { goingRight = false; yoff = -20; }
        else if (s.name === "Chemicals") { goingRight = width >= 500; yoff = width < 500 ? 12 : 0; }
        else if (s.name === "Defence" || s.name === "Railways") { goingRight = false; if (s.name === "Railways") yoff = -10; }
        else if (s.name === "Fin Services") {
          if (width < 500) {
            parts.push('<line x1="' + cx.toFixed(1) + '" y1="' + (cy + r).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y2="' + (cy + r + 8).toFixed(1) + '" stroke="#8b949e" stroke-width="1"/>');
            parts.push('<text x="' + cx.toFixed(1) + '" y="' + (cy + r + 18).toFixed(1) + '" text-anchor="middle" class="blab">' + esc(short) + "</text>");
            parts.push('<text x="' + cx.toFixed(1) + '" y="' + (cy + r + 28).toFixed(1) + '" text-anchor="middle" class="bpct ' + cls(s.v) + '">' + pc(s.v) + "</text>");
            return;
          }
          goingRight = false;
        } else if (s.name === "IT") goingRight = false;
        else if (s.name === "Media") { goingRight = false; yoff = -8; }
        else if (s.name === "Realty") { goingRight = false; yoff = 10; }
        else if (s.name === "Cement") { goingRight = width >= 500; if (width < 500) { short = "Cem"; goingRight = false; yoff = -12; } }
        else if (s.name === "Auto") { goingRight = true; yoff = 12; }
        if (gi >= ncol - 1 && goingRight) goingRight = false;
        if (goingRight && cx + r + 12 + estW > width - 4) goingRight = false;
        if (!goingRight && cx - r - 12 - estW < 4) {
          if (cx + r + 12 + estW <= width - 4) goingRight = true;
          else placeAbove = true;
        }
        if (placeAbove) {
          parts.push('<line x1="' + cx.toFixed(1) + '" y1="' + (cy - r).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y2="' + (cy - r - 8).toFixed(1) + '" stroke="#8b949e" stroke-width="1"/>');
          parts.push('<text x="' + cx.toFixed(1) + '" y="' + (cy - r - 18).toFixed(1) + '" text-anchor="middle" class="blab">' + esc(short) + "</text>");
          parts.push('<text x="' + cx.toFixed(1) + '" y="' + (cy - r - 8).toFixed(1) + '" text-anchor="middle" class="bpct ' + cls(s.v) + '">' + pc(s.v) + "</text>");
          return;
        }
        var x1, x2, anchor, tx;
        if (goingRight) { x1 = cx + r + 2; x2 = cx + r + 9; anchor = "start"; tx = Math.min(x2 + 2, width - 4); }
        else { x1 = cx - r - 2; x2 = cx - r - 9; anchor = "end"; tx = Math.max(x2 - 2, 4); }
        var ly = Math.max(padT + 16, Math.min(height - padB - 8, cy + yoff));
        parts.push('<line x1="' + x1.toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="#8b949e" stroke-width="1"/>');
        parts.push('<text x="' + tx.toFixed(1) + '" y="' + (ly - 3).toFixed(1) + '" text-anchor="' + anchor + '" class="blab">' + esc(short) + "</text>");
        parts.push('<text x="' + tx.toFixed(1) + '" y="' + (ly + 9).toFixed(1) + '" text-anchor="' + anchor + '" class="bpct ' + cls(s.v) + '">' + pc(s.v) + "</text>");
      });
      return '<svg viewBox="0 0 ' + width + ' ' + height + '" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sector horizon bubble chart" preserveAspectRatio="xMidYMid meet">' + parts.join("") + "</svg>";
    }

    function topN(secs, range, n, dir) {
      return secs.slice().filter(function (s) { return s.chg && s.chg[range] != null; })
        .sort(function (a, b) { return dir * ((b.chg[range] || 0) - (a.chg[range] || 0)); })
        .slice(0, n);
    }
    function listLabel(arr, range) {
      return arr.map(function (s) { return s.name + " " + pc(s.chg[range]); }).join(", ");
    }

    function render(root, data, state) {
      var range = state.range || "today";
      var wide = root.clientWidth >= 700 || (window.matchMedia && window.matchMedia("(orientation: landscape) and (max-width: 1000px)").matches);
      var w = wide ? 890 : 388, h = wide ? 320 : 388;
      var nifty = data.nifty || {};
      var secs = data.sectors || [];
      var stale = data.stale || (data.stale_notes && data.stale_notes.length);
      var head = '<div class="rotmap-head"><div><h2>Sector Rotation</h2><p>Last session ' + esc(data.last_session_label || data.last_session || "") +
        " · Nifty 50 " + inr(nifty.last) + " " + pc((nifty.chg || {}).today) + "</p></div></div>";
      var notes = [];
      if (stale) notes.push('<div class="rotmap-note stale">Data may be stale' + (data.stale_notes && data.stale_notes.length ? ": " + esc(data.stale_notes.join(" · ")) : ".") + "</div>");
      notes.push('<div class="rotmap-note">Public NSE / Yahoo figures — not Fyers live, not livegate. Existing RRG and ranking stay on the Live rotation sub-tab.</div>');
      var chips = '<div class="seg rotmap-chips" id="rotmap-chips">' +
        [["today", "Today"], ["w1", "1W"], ["m1", "1M"]].map(function (p) {
          return '<button type="button" data-r="' + p[0] + '"' + (range === p[0] ? ' class="on"' : "") + ">" + p[1] + "</button>";
        }).join("") + "</div>";
      var rngName = range === "w1" ? "1 week" : range === "m1" ? "1 month" : "Today";
      var chart = '<div class="rotmap-panel"><h3>Sector horizon · ' + rngName + " · 20 NSE sectors vs Nifty</h3>" +
        '<div class="rotmap-chart" id="rotmap-chart">' + bubbleSvg(data, range, w, h) + "</div>" +
        '<p class="rotmap-hint">Named bubbles: top 5 and bottom 5. Tap a bubble for the rest. Pinch to zoom / rotate for landscape.</p></div>';
      var leadT = topN(secs, "today", 3, 1), lagT = topN(secs, "today", 3, -1);
      var leadW = topN(secs, "w1", 3, 1), lagW = topN(secs, "w1", 3, -1);
      var leadM = topN(secs, "m1", 3, 1), lagM = topN(secs, "m1", 3, -1);
      var ll = '<div class="rotmap-panel rotmap-ll">' +
        "<div><b>Today</b> Leaders: " + esc(listLabel(leadT, "today")) + " · Laggards: " + esc(listLabel(lagT, "today")) + "</div>" +
        "<div><b>1 week</b> Leaders: " + esc(listLabel(leadW, "w1")) + " · Laggards: " + esc(listLabel(lagW, "w1")) + "</div>" +
        "<div><b>1 month</b> Leaders: " + esc(listLabel(leadM, "m1")) + " · Weakest: " + esc(listLabel(lagM, "m1")) + "</div></div>";
      var ranked = secs.slice().filter(function (s) { return s.chg && s.chg[range] != null; })
        .sort(function (a, b) { return (b.chg[range] || 0) - (a.chg[range] || 0); });
      var rows = "";
      ranked.forEach(function (s, i) {
        if (i === 5 && ranked.length > 8) rows += '<tr class="gap"><td colspan="3">····</td></tr>';
        if (i >= 5 && i < ranked.length - 5) return;
        rows += "<tr><td>" + (i + 1) + ".</td><td>" + esc(s.name) + '</td><td class="' + cls(s.chg[range]) + '">' + pc(s.chg[range]) + "</td></tr>";
      });
      var rank = '<div class="rotmap-panel"><h3>Leaders / laggards <span class="rotmap-hint" style="display:inline;margin:0">' + rngName + " · vs Nifty " + pc((nifty.chg || {})[range]) + "</span></h3>" +
        '<table class="rotmap-rank">' + rows + "</table></div>";

      var radar = data.radar || {};
      var radarHtml = "";
      if (radar.included) {
        radarHtml = '<div class="rotmap-panel"><h3>Stocks in Radar <span class="rotmap-hint" style="display:inline;margin:0">' +
          (radar.ready_count || 0) + " ready · " + (radar.triggered_count || 0) + " triggered · " + (radar.open_count || 0) + " open" +
          (radar.as_of_ist ? " · scanned " + esc(radar.as_of_ist) : "") + "</span></h3>";
        if (!radar.auto_refresh) radarHtml += '<p class="rotmap-hint">' + esc(radar.note || "Snapshot — not updated by the daily job.") + "</p>";
        if (radar.triggered && radar.triggered.length) {
          radarHtml += '<div class="rotmap-rsec">Triggered · last close, buy at the next open</div>';
          radar.triggered.forEach(function (s) {
            radarHtml += '<div class="rotmap-rrow"><span class="rotmap-tag go">TRIGGERED</span><b>' + esc(s.sym) + "</b>" +
              '<span class="rotmap-rmeta">buy ~' + inr(s.p_in) + " · SL " + inr(s.stop) + " · T " + inr(s.target) +
              (s.rs63 != null ? " · RS " + (s.rs63 >= 0 ? "+" : "") + Number(s.rs63).toFixed(1) : "") + "</span>" +
              '<span class="rotmap-rnote">at the next open</span></div>';
          });
        }
        var ready = radar.ready || [];
        radarHtml += '<div class="rotmap-rsec">Ready · waiting for the trigger <span>showing ' + Math.min(6, ready.length) + " of " + (radar.ready_count || ready.length) + "</span></div>";
        ready.slice(0, 6).forEach(function (s) {
          radarHtml += '<div class="rotmap-rrow"><span class="rotmap-tag ready">READY</span><b>' + esc(s.sym) + "</b>" +
            '<span class="rotmap-rmeta">now ' + inr(s.close) + " · buy &gt; " + inr(s.trigger) + " · SL " + inr(s.stop) +
            (s.dist_pct != null ? " · " + Number(s.dist_pct).toFixed(2) + "% to trigger" : "") + "</span></div>";
        });
        var opens = radar.open || [];
        radarHtml += '<div class="rotmap-rsec">Open trades showing ' + Math.min(6, opens.length) + " of " + (radar.open_count || opens.length) + "</div>";
        opens.slice(0, 6).forEach(function (s) {
          radarHtml += '<div class="rotmap-rrow"><span class="rotmap-tag open">OPEN</span><b>' + esc(s.sym) + "</b>" +
            '<span class="rotmap-rmeta">since ' + esc(s.t_in_date || "") + " · in " + inr(s.p_in) + " · now " + inr(s.p_out) + " · SL " + inr(s.stop) + "</span>" +
            (s.pct != null ? '<span class="rotmap-rmeta ' + cls(s.pct) + '">' + pc(s.pct) + "</span>" : "") + "</div>";
        });
        radarHtml += "</div>";
      }

      var leaderOfficial = (topN(secs, "today", 1, 1)[0] || {}).official;
      if (!state.openIx) state.openIx = leaderOfficial || "Nifty India Defence";
      var kinds = [
        ["thematic", "Official thematic indices used on the bubble chart"],
        ["sectoral", "Official sectoral indices"],
        ["other", "Other official NSE lists (same drill-down after a build)"]
      ];
      var ixHtml = '<div class="rotmap-panel"><h3>Sectors → Stocks <span class="rotmap-hint" style="display:inline;margin:0">official NSE lists · tap a row</span></h3>';
      kinds.forEach(function (k) {
        var list = (data.indices || []).filter(function (i) { return i.kind === k[0]; });
        if (!list.length) return;
        ixHtml += '<div class="rotmap-khead">' + esc(k[1]) + "</div>";
        list.forEach(function (ix) {
          var open = state.openIx === ix.name;
          var star = ix.official === false ? " *" : "";
          ixHtml += '<button type="button" class="rotmap-ix-row' + (open ? " open" : "") + '" data-ix="' + esc(ix.name) + '">' +
            '<span class="chev">' + (open ? "▼" : "▶") + '</span><span class="nm">' + esc(ix.name) + star + "</span>" +
            '<span class="cnt">' + (ix.count || (ix.members || []).length) + " stocks</span>" +
            '<span class="pc ' + cls(ix.chg_pct) + '">' + pc(ix.chg_pct) + "</span></button>";
          if (open) {
            ixHtml += '<table class="rotmap-members"><thead><tr><th>Stock</th><th class="r">LTP</th><th class="r">Session %</th></tr></thead><tbody>';
            (ix.members || []).slice().sort(function (a, b) { return (b.pct || -999) - (a.pct || -999); }).forEach(function (m) {
              ixHtml += "<tr><td>" + esc(m.sym) + '</td><td class="r">' + inr(m.ltp) + '</td><td class="r ' + cls(m.pct) + '">' + pc(m.pct) + "</td></tr>";
            });
            ixHtml += "</tbody></table>";
          }
        });
      });
      var footBits = [
        "Figures: last session " + (data.last_session_label || data.last_session || "") + ". Nifty 50 " + inr(nifty.last) + " " + pc((nifty.chg || {}).today) + ".",
        "Index members from official NSE / Nifty constituent CSVs on nsearchives.nseindia.com (Tourism from niftyindices.com).",
        "Nifty Infrastructure official CSV was not found (*). Prices from Yahoo Finance daily bars.",
        "Delayed public data, not Fyers live. Radar list is a " + esc((radar.as_of_ist || "dated") + " snapshot") + " and is not auto-refreshed.",
        "Generated " + esc(data.generated_ist || "") + "."
      ];
      ixHtml += '<p class="rotmap-foot">' + footBits.join(" ") + "</p></div>";

      root.innerHTML = head + notes.join("") + chips + '<p class="rotmap-hint">Chips switch the chart. This view uses the last closed session.</p>' + chart + ll + rank + radarHtml + ixHtml;

      var chipBox = $("rotmap-chips");
      if (chipBox) chipBox.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-r]");
        if (!b) return;
        state.range = b.getAttribute("data-r");
        render(root, data, state);
      });
      root.querySelectorAll(".rotmap-ix-row").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var name = btn.getAttribute("data-ix");
          state.openIx = state.openIx === name ? "" : name;
          render(root, data, state);
        });
      });
      var chartEl = $("rotmap-chart");
      if (chartEl) {
        var tip = document.createElement("div");
        tip.className = "rotmap-tip";
        tip.hidden = true;
        chartEl.style.position = "relative";
        chartEl.appendChild(tip);
        chartEl.addEventListener("click", function (e) {
          var c = e.target.closest("circle.rot-bub");
          if (!c) { tip.hidden = true; return; }
          tip.hidden = false;
          tip.innerHTML = "<b>" + esc(c.getAttribute("data-name")) + "</b> " + pc(Number(c.getAttribute("data-v")));
          var rec = chartEl.getBoundingClientRect();
          tip.style.left = Math.min(rec.width - 160, Math.max(4, e.clientX - rec.left - 20)) + "px";
          tip.style.top = Math.max(4, e.clientY - rec.top - 36) + "px";
        });
      }
    }

    function showPane(tab, pane) {
      var live = $("rot-live"), map = $("rot-map");
      if (!live || !map) return;
      var isMap = pane === "map";
      live.hidden = isMap;
      map.hidden = !isMap;
      tab.querySelectorAll(".rotmap-subs button").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-pane") === pane);
      });
      try { localStorage.setItem(LS_PANE, pane); } catch (e) {}
    }

    function mount() {
      var tab = $("tab-rotation");
      if (!tab || tab.dataset.rotmap === "1") return;
      tab.dataset.rotmap = "1";
      injectCss();
      var existing = Array.prototype.slice.call(tab.children);
      var bar = document.createElement("div");
      bar.className = "rotmap-subs";
      bar.innerHTML = '<button type="button" data-pane="live" class="on">Live rotation</button><button type="button" data-pane="map">Rotation map</button>';
      var live = document.createElement("div");
      live.id = "rot-live";
      existing.forEach(function (n) { live.appendChild(n); });
      var map = document.createElement("div");
      map.id = "rot-map";
      map.hidden = true;
      tab.insertBefore(bar, tab.firstChild);
      tab.appendChild(live);
      tab.appendChild(map);
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-pane]");
        if (!b) return;
        showPane(tab, b.getAttribute("data-pane"));
      });
      var want = "live";
      try {
        if ((location.hash || "").replace(/^#/, "") === "rotation-map") want = "map";
        else if (localStorage.getItem(LS_PANE) === "map" || localStorage.getItem(LS_PANE) === "live") want = localStorage.getItem(LS_PANE);
      } catch (e) {}
      showPane(tab, want);

      fetch(DATA_URL, { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (data) {
        var state = { range: "today", openIx: null };
        render(map, data, state);
        var onResize;
        onResize = function () {
          if (!map.hidden) render(map, data, state);
        };
        window.addEventListener("resize", function () {
          clearTimeout(map._rz);
          map._rz = setTimeout(onResize, 200);
        });
        window.addEventListener("orientationchange", function () { setTimeout(onResize, 250); });
      }).catch(function (err) {
        try { console.warn("Rotation map data", err); } catch (e) {}
        map.innerHTML = '<div class="rotmap-err">Rotation map data could not be loaded. Live rotation (RRG) is unchanged.</div>';
      });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { try { mount(); } catch (e) { try { console.warn("Rotation map", e); } catch (e2) {} } });
    else mount();
  } catch (e) {
    try { console.warn("Rotation map failed to start", e); } catch (e2) {}
  }
})();
