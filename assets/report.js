/* ==========================================================================
   spec-docs · 공통 리포트 셸 + 계층 데이터 흐름 렌더러
   - 문서 상단 바(← 목록으로 · 테마 전환) 주입
   - 계층(tier) 배치와 임의 엣지(from→to) 를 점선 + 다이아몬드 허브 + 패킷으로 렌더
   - 노드 좌표를 getBoundingClientRect 로 읽어 SVG 오버레이를 그리고,
     ResizeObserver 로 폭이 바뀌면 다시 그린다.
   데이터 계약(신규):  window.REPORT_FLOW = { nodes, edges, cases, intervalMs, selected }
     nodes: [{ id, layer, kicker, title, titleHtml, sub, desc, code, lang, changed }]
     edges: [{ from, to, label }]  (생략하면 nodes 순서대로 연결)
     cases: [{ label, steps: [{ node, text }], end: "ok"|"err"|"wait", blocked, failAt }]
   하위 호환: 전역 NODES + CASES / NODES + SCENARIOS(<select> 옵션 키) / INTERVAL_MS
   ========================================================================== */
(function () {
  "use strict";

  /* ---------- 문서 상단 바 -------------------------------------------------- */

  var THEME_SWITCH =
    '<div class="theme-switch" role="group" aria-label="테마 선택">' +
    '<button type="button" class="theme-opt" data-theme-value="a2ui" aria-pressed="true">' +
    '<span class="theme-dot" aria-hidden="true"></span>A2UI</button>' +
    '<button type="button" class="theme-opt" data-theme-value="editorial" aria-pressed="false">' +
    '<span class="theme-dot" aria-hidden="true"></span>Editorial</button>' +
    "</div>";

  function mountBar() {
    if (document.querySelector(".doc-bar")) return;
    var bar = document.createElement("header");
    bar.className = "doc-bar";
    bar.innerHTML =
      '<div class="doc-bar-inner">' +
      '<a class="doc-back" href="../index.html"><span aria-hidden="true">←</span>목록으로</a>' +
      '<div class="doc-bar-actions">' + THEME_SWITCH + "</div>" +
      "</div>";
    document.body.insertBefore(bar, document.body.firstChild);
    if (window.SpecTheme) window.SpecTheme.wire(bar);
  }

  /* ---------- 유틸 ----------------------------------------------------------- */

  var NS = "http://www.w3.org/2000/svg";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function inlineHtml(s) {
    return esc(s).replace(/`([^`]{1,240})`/g, "<code>$1</code>");
  }

  /* 제목의 `클래스명.메서드명`에서 메서드 쪽을 통째로 묶어 점 앞에서만 줄이 바뀌게 한다. */
  var METHOD_RE = /^(.*?)([.#][A-Za-z_$][\w$]*)$/;

  function titleHtmlOf(n) {
    if (n.titleHtml) return n.titleHtml;
    var raw = String(n.title || n.id || "");
    var m = raw.match(METHOD_RE);
    if (m && m[1]) {
      return esc(m[1]) + '<span class="node-method">' + esc(m[2]) + "</span>";
    }
    return esc(raw);
  }

  function globalVar(name) {
    try {
      return (0, eval)(name);
    } catch (e) {
      return undefined;
    }
  }

  function clampIdx(i, n) {
    return Math.max(0, Math.min(n - 1, i));
  }

  /* ---------- 데이터 정규화 -------------------------------------------------- */

  function readNodes(cfg) {
    var raw = (cfg && cfg.nodes && cfg.nodes.length) ? cfg.nodes : globalVar("NODES");
    if (!raw || !raw.length) return [];
    return raw.map(function (n, i) {
      var node = {};
      for (var k in n) if (Object.prototype.hasOwnProperty.call(n, k)) node[k] = n[k];
      if (!node.id) node.id = "n" + i;
      return node;
    });
  }

  function readEdges(cfg, nodes, byId) {
    var list = cfg.edges;
    if (!list || !list.length) {
      list = [];
      for (var i = 0; i < nodes.length - 1; i++) {
        list.push({ from: nodes[i].id, to: nodes[i + 1].id });
      }
    }
    return list
      .map(function (e) {
        var from = typeof e.from === "number" ? (nodes[e.from] || {}).id : e.from;
        var to = typeof e.to === "number" ? (nodes[e.to] || {}).id : e.to;
        return { from: from, to: to, label: e.label || "" };
      })
      .filter(function (e) {
        return byId.indexOf(e.from) >= 0 && byId.indexOf(e.to) >= 0 && e.from !== e.to;
      });
  }

  /* ---------- 계층 배치 ------------------------------------------------------ */

  function resolveTiers(nodes, cfg) {
    var hasLayer = nodes.some(function (n) {
      return n.layer != null || n.tier != null;
    });

    if (hasLayer) {
      var groups = {};
      nodes.forEach(function (n, i) {
        var l = Number(n.layer != null ? n.layer : n.tier);
        if (!isFinite(l)) l = 0;
        if (!groups[l]) groups[l] = [];
        groups[l].push(i);
      });
      return Object.keys(groups)
        .map(Number)
        .sort(function (a, b) { return a - b; })
        .map(function (k) {
          return { items: groups[k], reversed: false };
        });
    }

    var total = nodes.length;
    if (total <= 3) {
      return [{ items: nodes.map(function (_, i) { return i; }), reversed: false }];
    }

    // 3칸을 넘으면 계층으로 감는다 (4 → 2·2, 5 → 3·2, 7 → 3·2·2 …)
    var rows = Math.ceil(total / 3);
    var base = Math.floor(total / rows);
    var extra = total % rows;
    var sizes = [];
    for (var r = 0; r < rows; r++) sizes.push(base + (r < extra ? 1 : 0));

    var tiers = [];
    var cursor = 0;
    sizes.forEach(function (size, r) {
      var items = [];
      for (var k = 0; k < size; k++) items.push(cursor + k);
      cursor += size;
      tiers.push({ items: items, reversed: r % 2 === 1 });
    });
    return tiers;
  }

  /* ---------- 케이스 정규화 -------------------------------------------------- */

  function normalizeCase(c, i) {
    var steps = (c.steps || []).map(function (s) {
      if (typeof s === "string") return { text: s };
      return { text: s.text == null ? "" : s.text, node: s.node, at: s.at };
    });
    var failAt = typeof c.failAt === "number" ? c.failAt : -1;
    var outcome = c.outcome || (c.end === "err" || c.blocked || failAt >= 0 ? "fail" : "ok");
    return {
      label: c.label || "케이스 " + (i + 1),
      value: c.value != null ? String(c.value) : String(i),
      steps: steps,
      failAt: failAt,
      blocked: !!c.blocked,
      end: c.end || (outcome === "fail" ? "err" : "ok"),
      outcome: outcome === "fail" ? "fail" : "ok"
    };
  }

  function readCases(cfg, selectEl, nodes) {
    var out = [];

    if (cfg.cases && cfg.cases.length) {
      return cfg.cases.map(normalizeCase);
    }

    var scenarios = globalVar("SCENARIOS");
    if (scenarios && typeof scenarios === "object") {
      var opts = selectEl
        ? Array.prototype.map.call(selectEl.options, function (o) {
            return { value: o.value, label: (o.textContent || "").trim() };
          })
        : [];
      opts.forEach(function (o) {
        var s = scenarios[o.value];
        if (s) out.push(normalizeCase({ label: o.label, value: o.value, steps: s.steps, failAt: s.failAt, blocked: s.blocked, end: s.end }, out.length));
      });
      if (out.length) return out;
    }

    var legacy = globalVar("CASES");
    if (legacy && legacy.length) {
      return legacy.map(normalizeCase);
    }

    return out;
  }

  /* ---------- 흐름 렌더러 ---------------------------------------------------- */

  function mountFlow(graph) {
    var cfg = window.REPORT_FLOW || {};
    var nodes = readNodes(cfg);
    if (!nodes.length) return;

    var byId = nodes.map(function (n) { return n.id; });
    var edges = readEdges(cfg, nodes, byId);
    var tiers = resolveTiers(nodes, cfg);

    var selectEl = document.getElementById("reqCase");
    var runBtn = document.getElementById("runBtn");
    var statusEl = document.getElementById("flowStatus");
    var inspectorEl = document.getElementById("inspector");
    var cases = readCases(cfg, selectEl, nodes);
    var interval = Number(cfg.intervalMs) || Number(globalVar("INTERVAL_MS")) || 1400;

    var indexOf = {};
    byId.forEach(function (id, i) { indexOf[id] = i; });

    var state = {
      selected: typeof cfg.selected === "number" ? clampIdx(cfg.selected, nodes.length) : 0,
      active: -1,
      blocked: -1,
      outcome: "",
      reached: []
    };
    var timer = null;
    var lastSize = "";

    /* -- 노드 상태 계산 -- */
    function nodeClass(i) {
      var cls = ["flow-node"];
      if (i === state.selected) cls.push("is-selected");
      if (i === state.blocked) {
        cls.push("is-blocked");
        if (state.outcome === "fail") cls.push("is-fail");
      } else if (i === state.active) {
        cls.push("is-active");
        if (state.outcome === "ok") cls.push("is-ok");
      } else if (state.reached.indexOf(i) >= 0) {
        cls.push("is-visited");
      }
      return cls.join(" ");
    }

    function nodeHtml(n, i) {
      var kickerText = n.kicker == null ? "" : String(n.kicker).trim();
      var kicker = kickerText
        ? '<span class="node-kicker' + (n.changed ? " is-new" : "") + '">' +
          '<span class="node-dot" aria-hidden="true"></span>' + esc(kickerText) + "</span>"
        : "";
      var title = titleHtmlOf(n);
      return (
        '<button type="button" class="' + nodeClass(i) + '" data-id="' + esc(n.id) + '" data-index="' + i + '">' +
        kicker +
        '<span class="node-title">' + title + "</span>" +
        (n.sub ? '<span class="node-sub">' + esc(n.sub) + "</span>" : "") +
        "</button>"
      );
    }

    /* -- 골격 -- */
    function build() {
      graph.classList.add("flow-graph");
      graph.innerHTML =
        tiers
          .map(function (t) {
            return (
              '<div class="flow-tier' + (t.reversed ? " is-reversed" : "") + '" data-count="' + t.items.length + '">' +
              t.items.map(function (i) { return nodeHtml(nodes[i], i); }).join("") +
              "</div>"
            );
          })
          .join("") + '<svg class="flow-edges" aria-hidden="true"></svg>';
      lastSize = "";
    }

    function paintNodes() {
      var els = graph.querySelectorAll(".flow-node");
      for (var i = 0; i < els.length; i++) {
        var idx = Number(els[i].getAttribute("data-index"));
        els[i].className = nodeClass(idx);
        els[i].setAttribute("aria-pressed", idx === state.selected ? "true" : "false");
      }
    }

    /* -- 엣지 상태 -- */
    function edgeState(to, from) {
      if (state.blocked >= 0 && to === state.blocked) return "is-blocked";
      if (state.active >= 0 && to === state.active) return "is-active";
      if (state.reached.indexOf(to) >= 0 && state.reached.indexOf(from) >= 0) return "is-visited";
      return "";
    }

    function sameRow(a, b) {
      return Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < Math.max(6, Math.min(a.h, b.h) * 0.25);
    }

    function pathFor(a, b, ax, bx) {
      var acx = a.x + a.w * (ax == null ? 0.5 : ax), acy = a.y + a.h / 2;
      var bcx = b.x + b.w * (bx == null ? 0.5 : bx), bcy = b.y + b.h / 2;

      if (sameRow(a, b)) {
        if (bcx >= acx) return "M" + (a.x + a.w) + " " + acy + "L" + b.x + " " + bcy;
        return "M" + a.x + " " + acy + "L" + (b.x + b.w) + " " + bcy;
      }

      var down = bcy > acy;
      var sx = acx, sy = down ? a.y + a.h : a.y;
      var tx = bcx, ty = down ? b.y : b.y + b.h;
      var gap = Math.abs(ty - sy);
      var k = down ? 1 : -1;

      if (Math.abs(tx - sx) < 2) {
        return "M" + sx + " " + sy + "L" + tx + " " + ty;
      }
      return (
        "M" + sx + " " + sy +
        "C" + sx + " " + (sy + k * gap * 0.55) +
        " " + tx + " " + (ty - k * gap * 0.55) +
        " " + tx + " " + ty
      );
    }

    function svgEl(name, attrs) {
      var el = document.createElementNS(NS, name);
      for (var k in attrs) el.setAttribute(k, attrs[k]);
      return el;
    }

    function drawEdges() {
      var svg = graph.querySelector(".flow-edges");
      if (!svg) return;

      var gr = graph.getBoundingClientRect();
      var rects = {};
      Array.prototype.forEach.call(graph.querySelectorAll(".flow-node"), function (el) {
        var r = el.getBoundingClientRect();
        rects[el.getAttribute("data-id")] = {
          x: r.left - gr.left,
          y: r.top - gr.top,
          w: r.width,
          h: r.height
        };
      });

      var w = Math.round(gr.width * 100) / 100;
      var h = Math.round(gr.height * 100) / 100;
      svg.setAttribute("viewBox", "0 0 " + w + " " + h);
      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
      svg.innerHTML = "";

      // 같은 노드로 모이거나 갈라지는 엣지는 노드 폭 안에서 앵커를 나눠 그린다.
      var outCount = {}, inCount = {}, outSeen = {}, inSeen = {};
      edges.forEach(function (e) {
        outCount[e.from] = (outCount[e.from] || 0) + 1;
        inCount[e.to] = (inCount[e.to] || 0) + 1;
      });

      var drawn = [];
      edges.forEach(function (e, i) {
        var a = rects[e.from], b = rects[e.to];
        if (!a || !b) return;
        var st = edgeState(indexOf[e.to], indexOf[e.from]);
        outSeen[e.from] = (outSeen[e.from] || 0) + 1;
        inSeen[e.to] = (inSeen[e.to] || 0) + 1;
        var ax = outSeen[e.from] / (outCount[e.from] + 1);
        var bx = inSeen[e.to] / (inCount[e.to] + 1);
        var path = svgEl("path", {
          id: "spec-edge-" + i,
          class: "flow-edge " + st,
          d: pathFor(a, b, ax, bx)
        });
        svg.appendChild(path);
        drawn.push({ i: i, e: e, st: st, path: path, a: a, b: b });
      });

      var pending = [];
      drawn.forEach(function (d) {
        var len = 0;
        try { len = d.path.getTotalLength(); } catch (err) { len = 0; }
        if (!len) return;

        var mid = d.path.getPointAtLength(len * 0.5);
        var mx = mid.x, my = mid.y;

        // 다이아몬드 허브
        svg.appendChild(
          svgEl("path", {
            class: "flow-hub " + d.st,
            d: "M" + (mx - 4) + " " + my + "L" + mx + " " + (my - 4) + "L" + (mx + 4) + " " + my + "L" + mx + " " + (my + 4) + "Z"
          })
        );

        // 진행 방향 표시(끝점 화살촉)
        var tip = d.path.getPointAtLength(Math.max(0, len - 1));
        var prev = d.path.getPointAtLength(Math.max(0, len - 8));
        var deg = (Math.atan2(tip.y - prev.y, tip.x - prev.x) * 180) / Math.PI;
        svg.appendChild(
          svgEl("path", {
            class: "flow-tip " + d.st,
            d: "M-4.5 -3L0 0L-4.5 3",
            transform: "translate(" + tip.x + " " + tip.y + ") rotate(" + deg + ")"
          })
        );

        // 계층 사이 엣지의 라벨
        if (d.e.label && !sameRow(d.a, d.b)) {
          var t = svgEl("text", { class: "edge-label " + d.st, x: mx, y: my - 9 });
          t.textContent = d.e.label;
          svg.appendChild(t);
        }

        // 패킷 — 외곽 글로우 링 + 코어가 활성 엣지를 따라 이동한다.
        if (d.st === "is-active" || d.st === "is-blocked") {
          var blockedCls = d.st === "is-blocked" ? " is-blocked" : "";
          var packetGroup = svgEl("g", { class: "flow-packet-group" });
          packetGroup.appendChild(svgEl("circle", { class: "flow-packet-glow" + blockedCls, r: "9", cx: "0", cy: "0" }));
          packetGroup.appendChild(svgEl("circle", { class: "flow-packet" + blockedCls, r: "5", cx: "0", cy: "0" }));
          var am = svgEl("animateMotion", { dur: "1.15s", fill: "freeze", begin: "indefinite" });
          var mp = svgEl("mpath", {});
          mp.setAttribute("href", "#spec-edge-" + d.i);
          mp.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#spec-edge-" + d.i);
          am.appendChild(mp);
          packetGroup.appendChild(am);
          svg.appendChild(packetGroup);
          pending.push(am);
        }
      });

      pending.forEach(function (am) {
        try { am.beginElement(); } catch (err) { /* SMIL 미지원 */ }
      });
    }

    /* -- 인스펙터 -- */
    function renderInspector() {
      if (!inspectorEl) return;
      var n = nodes[state.selected];
      if (!n) { inspectorEl.innerHTML = ""; return; }

      var outs = edges.filter(function (e) { return e.from === n.id; });
      var nextLabel = outs
        .map(function (e) { return nodes[indexOf[e.to]].title || nodes[indexOf[e.to]].id; })
        .join(" · ");
      var edgeChip = nextLabel
        ? '<span class="inspector-edge"><span aria-hidden="true">→</span> 다음: <strong>' + esc(nextLabel) + "</strong></span>"
        : "";
      var kickerText = n.kicker == null ? "" : String(n.kicker).trim();

      inspectorEl.innerHTML =
        '<div class="inspector-head">' +
        (kickerText ? '<span class="inspector-kicker">' + esc(kickerText) + "</span>" : "") +
        '<span class="inspector-title">' + esc(n.title || n.id) + "</span>" +
        edgeChip +
        "</div>" +
        '<div class="inspector-desc">' + inlineHtml(n.desc || n.sub || "") + "</div>" +
        (n.code
          ? '<pre><code class="language-' + esc(n.lang || "kotlin") + '" id="inspectorCode"></code></pre>'
          : "");

      var codeEl = document.getElementById("inspectorCode");
      if (codeEl && n.code) {
        codeEl.textContent = n.code;
        if (window.hljs) {
          try { window.hljs.highlightElement(codeEl); } catch (err) { /* noop */ }
        }
      }
    }

    function renderAll() {
      paintNodes();
      drawEdges();
      renderInspector();
    }

    /* -- 노드 선택 -- */
    function selectNode(i) {
      if (i < 0 || i >= nodes.length) return;
      state.selected = i;
      paintNodes();
      renderInspector();
    }

    graph.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".flow-node") : null;
      if (!btn) return;
      selectNode(Number(btn.getAttribute("data-index")));
    });

    graph.addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      var btn = ev.target.closest ? ev.target.closest(".flow-node") : null;
      if (!btn) return;
      ev.preventDefault();
      var i = Number(btn.getAttribute("data-index"));
      var next = clampIdx(i + (ev.key === "ArrowRight" ? 1 : -1), nodes.length);
      selectNode(next);
      var el = graph.querySelector('.flow-node[data-index="' + next + '"]');
      if (el) el.focus();
    });

    /* -- 케이스 실행 -- */
    function blockedIndex(c) {
      if (c.end === "ok") return -1;
      if (c.blocked && c.steps.length) {
        var last = c.steps[c.steps.length - 1];
        return stepNode(last, c.steps.length - 1);
      }
      if (c.failAt >= 0) return clampIdx(c.failAt, nodes.length);
      return -1;
    }

    function stepNode(step, k) {
      if (step.node != null && indexOf[step.node] != null) return indexOf[step.node];
      if (typeof step.at === "number") return clampIdx(step.at, nodes.length);
      return Math.min(k, nodes.length - 1);
    }

    function statusClass(c, blocked) {
      if (blocked) return "is-err";
      if (c.end === "err") return "is-err";
      if (c.end === "wait") return "is-wait";
      return "is-ok";
    }

    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
    }

    // 새 실행·케이스 변경 때 이전 상태를 남기지 않는다.
    function resetStates(keepSelected) {
      stop();
      state.active = -1;
      state.blocked = -1;
      state.outcome = "";
      state.reached = [];
      if (!keepSelected) state.selected = 0;
      if (statusEl) {
        statusEl.textContent = "";
        statusEl.style.display = "none";
        statusEl.className = "flow-status";
      }
    }

    function runCase(k) {
      resetStates(true);
      var c = cases[k];
      if (!c || !c.steps.length) return;
      var step = 0;

      function tick() {
        var s = c.steps[step];
        var at = stepNode(s, step);
        var last = step === c.steps.length - 1;
        var blocked = last ? blockedIndex(c) : -1;

        state.active = blocked >= 0 ? -1 : at;
        state.blocked = blocked;
        state.outcome = last ? (blocked >= 0 ? "fail" : "ok") : "";
        state.selected = blocked >= 0 ? blocked : at;
        if (state.reached.indexOf(at) < 0) state.reached.push(at);
        if (blocked >= 0 && state.reached.indexOf(blocked) < 0) state.reached.push(blocked);

        renderAll();

        if (statusEl) {
          statusEl.textContent = s.text;
          statusEl.style.display = "block";
          statusEl.className = "flow-status is-visible" + (last ? " " + statusClass(c, blocked >= 0) : "");
        }

        if (last) {
          stop();
        } else {
          step++;
        }
      }

      tick();
      timer = setInterval(tick, interval);
    }

    /* -- 컨트롤 -- */
    var field = selectEl && selectEl.closest ? selectEl.closest(".figure-controls") : null;
    if (field) field.classList.add("is-ready");

    if (selectEl && !selectEl.closest(".field")) {
      var wrap = document.createElement("label");
      wrap.className = "field";
      var cap = document.createElement("span");
      cap.className = "field-cap";
      cap.textContent = "Request";
      wrap.appendChild(cap);
      selectEl.parentNode.insertBefore(wrap, selectEl);
      wrap.appendChild(selectEl);
    }

    if (selectEl) {
      var keepOptions = !!(globalVar("SCENARIOS") && selectEl.options.length);
      if (!keepOptions) {
        selectEl.innerHTML = cases
          .map(function (c) {
            return '<option value="' + esc(c.value) + '">' + esc(c.label) + "</option>";
          })
          .join("");
      }
      selectEl.addEventListener("change", function () {
        resetStates(true);
        renderAll();
      });
    }

    if (runBtn) {
      runBtn.addEventListener("click", function () {
        var k = selectEl ? selectEl.selectedIndex : 0;
        runCase(k < 0 ? 0 : k);
      });
    }

    /* -- 리사이즈 대응 -- */
    function onResize() {
      var key = Math.round(graph.getBoundingClientRect().width) + "x" + Math.round(graph.getBoundingClientRect().height);
      if (key === lastSize) return;
      lastSize = key;
      drawEdges();
    }

    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { window.requestAnimationFrame(onResize); });
      ro.observe(graph);
    } else {
      window.addEventListener("resize", onResize);
    }

    build();
    renderAll();
  }

  /* ---------- 시작 ----------------------------------------------------------- */

  function init() {
    mountBar();
    var graph = document.getElementById("flowRow");
    if (graph) mountFlow(graph);
    if (window.hljs) {
      Array.prototype.forEach.call(document.querySelectorAll("pre code"), function (el) {
        if (el.closest(".inspector")) return;
        try { window.hljs.highlightElement(el); } catch (e) { /* noop */ }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
