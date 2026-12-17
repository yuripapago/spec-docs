/* ============================================================================
   scene.js — 캔버스 마운트
   컨테이너 박스(폭·높이)에 맞춰 논리 해상도를 정해 정수배로 키운다.
   (픽셀아트이므로 배율이 정수에 가까울수록 균일하다 — canvas 는 박스를 100% 채우고,
    비트맵 크기 = 박스/배율 이므로 확대 배율이 정확히 scale 이 된다)
   오버레이(이름표·말풍선·발화 링)는 앵커 좌표를 %로 변환해 배치.
   ========================================================================== */
window.Stage = (function () {
  'use strict';

  function mount(o) {
    var host = o.host;
    var canvas = o.canvas;
    var ov = host.querySelector('.ov');
    var t0 = performance.now();
    var tags = {}, ring = null, bubble = null;
    var lastAnchors = null, W = 0, H = 0;

    function ensureEls() {
      var anchors = lastAnchors || {};
      Object.keys(o.names || {}).forEach(function (id) {
        if (!anchors[id]) return;
        var el = tags[id];
        if (!el) {
          el = document.createElement('div');
          el.className = 'nametag';
          el.textContent = o.names[id];
          ov.appendChild(el);
          tags[id] = el;
        }
        el.classList.toggle('up', anchors[id].tag === 'head');
        el.classList.toggle('hot', id === o.speaker);
      });
      if (o.speaker && anchors[o.speaker]) {
        if (!ring) {
          ring = document.createElement('div');
          ring.className = 'speakring';
          ov.appendChild(ring);
        }
        if (o.bubble && !bubble) {
          bubble = document.createElement('div');
          bubble.className = 'bubble';
          bubble.textContent = o.bubble;
          ov.appendChild(bubble);
        }
      }
    }

    function place() {
      if (!lastAnchors) return;
      var a = lastAnchors;
      Object.keys(tags).forEach(function (id) {
        var n = a[id];
        if (!n) return;
        var el = tags[id];
        el.style.left = (n.x / W * 100) + '%';
        if (n.tag === 'head') {
          el.style.top = ((n.y - (o.tagGap || 1)) / H * 100) + '%';
        } else {
          el.style.top = ((n.feet / H * 100) + (o.tagOffset == null ? 0.7 : o.tagOffset)) + '%';
        }
      });
      if (ring && a[o.speaker]) {
        var s = a[o.speaker];
        ring.style.left = (s.x / W * 100) + '%';
        ring.style.top = (s.feet / H * 100) + '%';
        ring.style.width = (o.ringW || 12) + '%';
        ring.style.height = (o.ringH || 3.2) + '%';
      }
      if (bubble && a[o.speaker]) {
        var b = a[o.speaker];
        var tagOnHead = b.tag === 'head';
        bubble.style.left = Math.min(74, Math.max(26, b.x / W * 100)) + '%';
        bubble.style.top = ((b.y - (tagOnHead ? (o.bubbleLift || 4) : (o.bubbleLift || 2))) / H * 100) + '%';
      }
    }

    function drawOnce(animateT) {
      var cw = host.clientWidth || 390;
      var cs = typeof o.charScale === 'function' ? o.charScale(cw) : (o.charScale || 2);
      return PX.draw(canvas, o.scene, {
        W: W, H: H, t: animateT,
        speaker: o.speaker, charScale: cs,
        kind: o.char, prop: o.prop, tint: o.tint, posterBg: o.posterBg,
        chair: o.chair, mug: o.mug, seed: o.seed, speaking: o.speaking
      });
    }

    function size() {
      var cw = host.clientWidth || 390, ch = host.clientHeight || 190;
      var scale = o.scale ? (typeof o.scale === 'function' ? o.scale(cw) : o.scale) : (cw < 560 ? 1.5 : 2);
      var w = Math.max(60, Math.round(cw / scale));
      var h = Math.max(40, Math.round(ch / scale));
      if (w === W && h === H) return;
      W = w; H = h;
      lastAnchors = drawOnce((performance.now() - t0) / 1000);
      ensureEls();
      place();
    }

    function frame() {
      if (o.animate !== false && lastAnchors && W) {
        drawOnce((performance.now() - t0) / 1000);
      }
      requestAnimationFrame(frame);
    }

    size();
    window.addEventListener('resize', size);
    if (window.ResizeObserver) new ResizeObserver(size).observe(host);
    if (o.animate !== false) requestAnimationFrame(frame);

    return { size: size, canvas: canvas };
  }

  return { mount: mount };
})();
