/* 분당 정자 500m — Step 3: 절차적 스킨·재질 모듈
   · 외부 이미지 없이 CanvasTexture 로 파사드·도로·보도·수면·잔디 재질을 만든다.
   · 기준: 1 unit = 1 m. 텍스처 1장이 차지하는 실제 크기(m)를 tile 값으로 넘긴다.
   · 색은 모두 차분한 건축 모형 톤(채도 낮춤)으로 잡았다 — 어설픈 원색 금지.
   · 실측 대조: 그린팩토리(삼우·NBBJ, 초록 5색 수직 루버 + 라임스톤 포디움),
     1784(삼우, 실버 트리플 스킨 + 아트리움), 위성영상(옥상 태양광·헬리패드·잔디). */
window.DIORAMA_MAT = (function () {
  'use strict';
  var T = window.THREE;

  /* ── 작은 유틸 ─────────────────────────────────────── */
  function rngFactory(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function cv(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function hex(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }
  function mix(a, b, t) {
    var ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    var br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((ar + (br - ar) * t) << 16) | ((Math.round(ag + (bg - ag) * t)) << 8) | Math.round(ab + (bb - ab) * t);
  }
  /* 점 노이즈 — 매트한 모형 표면의 미세 결 */
  function speckle(g, w, h, count, amp, rand, alpha) {
    for (var i = 0; i < count; i++) {
      var x = rand() * w, y = rand() * h;
      var v = Math.round((rand() - 0.5) * 2 * amp);
      var c = v > 0 ? 255 : 0;
      g.fillStyle = 'rgba(' + c + ',' + c + ',' + c + ',' + (alpha || 0.05) * Math.abs(v) / amp + ')';
      g.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
    }
  }

  /* ── 텍스처 마감 ──────────────────────────────────── */
  function finish(c, tu, tv, opts) {
    opts = opts || {};
    var t = new T.CanvasTexture(c);
    t.wrapS = T.RepeatWrapping;
    t.wrapT = T.RepeatWrapping;
    if (opts.linear) t.encoding = T.LinearEncoding; else t.encoding = T.sRGBEncoding;
    t.anisotropy = opts.aniso || 4;
    t.repeat.set(1 / tu, 1 / tv);
    t.needsUpdate = true;
    return t;
  }

  /* ── 도로 아스팔트 ─────────────────────────────────── */
  function asphaltCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(11);
    g.fillStyle = '#514e49';
    g.fillRect(0, 0, S, S);
    // 굵은 골재 알갱이
    for (var i = 0; i < 2600; i++) {
      var v = Math.round(84 + r() * 56);
      g.fillStyle = 'rgba(' + v + ',' + (v - 3) + ',' + (v - 8) + ',' + (0.1 + r() * 0.3) + ')';
      var s = 0.8 + r() * 1.8;
      g.fillRect(r() * S, r() * S, s, s);
    }
    // 패임/보수 자국
    for (var k = 0; k < 5; k++) {
      g.fillStyle = 'rgba(52,50,46,' + (0.05 + r() * 0.06) + ')';
      g.beginPath();
      g.ellipse(r() * S, r() * S, 18 + r() * 40, 10 + r() * 26, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    speckle(g, S, S, 900, 22, r, 0.06);
    return c;
  }

  /* ── 보도 블록 ─────────────────────────────────────── */
  function paverCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(23);
    g.fillStyle = '#a7a29a';
    g.fillRect(0, 0, S, S);
    var cell = S / 8;                     // 3 m / 8 = 0.375 m 블록
    for (var y = 0; y < 8; y++) {
      for (var x = 0; x < 8; x++) {
        var v = Math.round(-7 + r() * 12);
        g.fillStyle = 'rgba(' + (v > 0 ? 255 : 0) + ',' + (v > 0 ? 255 : 0) + ',' + (v > 0 ? 250 : 0) + ',' +
          Math.abs(v) / 255 + ')';
        g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        // 블록 표면 미세 결
        for (var n = 0; n < 26; n++) {
          g.fillStyle = 'rgba(120,116,108,' + (0.03 + r() * 0.05) + ')';
          g.fillRect(x * cell + r() * cell, y * cell + r() * cell, 1, 1);
        }
      }
    }
    g.strokeStyle = 'rgba(126,121,112,0.55)';
    g.lineWidth = 1;
    for (var i = 0; i <= 8; i++) {
      g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, S); g.stroke();
      g.beginPath(); g.moveTo(0, i * cell); g.lineTo(S, i * cell); g.stroke();
    }
    return c;
  }

  /* ── 지형 결(색은 정점 색이 담당) ──────────────────── */
  function grainCanvas() {
    var S = 128, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(31);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, S, S);
    for (var i = 0; i < 5200; i++) {
      var v = Math.round(214 + r() * 70);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.16 + r() * 0.5) + ')';
      var s = 0.7 + r() * 1.6;
      g.fillRect(r() * S, r() * S, s, s);
    }
    return c;
  }

  /* ── 잔디 / 잔디밭 ─────────────────────────────────── */
  function grassCanvas(base, stripe, seed) {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(seed || 41);
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    // 잔디 결(짧은 선)
    for (var i = 0; i < 4200; i++) {
      var v = r();
      g.strokeStyle = v > 0.5 ? 'rgba(255,255,240,0.05)' : 'rgba(40,46,30,0.07)';
      g.lineWidth = 1;
      var x = r() * S, y = r() * S;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 1 - r() * 2); g.stroke();
    }
    // 잔디 깎은 줄무늬
    if (stripe) {
      for (var s = 0; s < 4; s++) {
        g.fillStyle = s % 2 ? 'rgba(255,255,235,0.045)' : 'rgba(30,38,22,0.045)';
        g.fillRect(0, s * S / 4, S, S / 4);
      }
    }
    for (var k = 0; k < 7; k++) {
      g.fillStyle = 'rgba(48,54,34,' + (0.03 + r() * 0.05) + ')';
      g.beginPath(); g.ellipse(r() * S, r() * S, 12 + r() * 30, 8 + r() * 18, r() * 3, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  /* ── 옥상(자갈·우레탄) ─────────────────────────────── */
  function roofCanvas(base, seed) {
    var S = 128, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(seed || 53);
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    for (var i = 0; i < 2400; i++) {
      var v = Math.round(120 + r() * 80);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v - 6) + ',' + (0.12 + r() * 0.3) + ')';
      g.fillRect(r() * S, r() * S, 1 + r(), 1 + r());
    }
    // 배수 구배 자국
    g.strokeStyle = 'rgba(70,68,64,0.08)';
    g.lineWidth = 2;
    for (var j = 0; j < 3; j++) {
      g.beginPath(); g.moveTo(0, j * S / 3 + 8); g.lineTo(S, j * S / 3 - 6); g.stroke();
    }
    return c;
  }

  /* ── 그린팩토리 — 딥그린 반사유리 + 사각 패널 격자 ────────────────
     실물 사진 대조: 짙은 에메랄드 유리면에 2 m 안팎의 사각 패널 격자가 또렷하고,
     상층부는 하늘을 받아 연두로 뜬다. 예전의 0.46 m 촘촘한 수직 핀은 원거리에서
     서브픽셀로 뭉개져 물결(모아레)을 만들었으므로 형상을 걷어내고,
     패널 격자를 텍스처(512 px = 6.4 m)로 키워 밉맵이 부드럽게 평균되게 했다. */
  function gfGlassCanvas(lighter) {
    var W = 1024, H = 512, c = cv(W, H), g = c.getContext('2d'), r = rngFactory(67);
    // 한 장 = 12.8 m × 6.4 m (패널 1.6 m — 8 × 4장). 타일이 작으면 패턴 반복이 눈에 띈다.
    var grd = g.createLinearGradient(0, 0, 0, H);
    if (lighter) {
      grd.addColorStop(0.00, '#6a9a6e');
      grd.addColorStop(0.46, '#4f8259');
      grd.addColorStop(1.00, '#356047');
    } else {
      grd.addColorStop(0.00, '#3a6349');
      grd.addColorStop(0.46, '#2a513c');
      grd.addColorStop(1.00, '#1a3a2b');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    // 패널마다 미세한 톤 차 — 판마다 반사가 조금씩 다르다(같은 값이 반복되지 않게)
    for (var py = 0; py < 4; py++) {
      for (var px = 0; px < 8; px++) {
        var v = r();
        g.fillStyle = v < 0.26 ? (lighter ? 'rgba(186,224,176,0.08)' : 'rgba(126,170,132,0.07)')
          : (v < 0.58 ? 'rgba(16,40,30,0.09)' : 'rgba(255,255,255,0.02)');
        g.fillRect(px * W / 8, py * H / 4, W / 8, H / 4);
      }
    }
    // 하늘 반사 — 사선으로 옅게
    g.save();
    g.globalAlpha = lighter ? 0.05 : 0.035;
    g.fillStyle = '#eaf6e6';
    g.beginPath(); g.moveTo(-40, H); g.lineTo(W * 0.5, 0); g.lineTo(W * 0.72, 0); g.lineTo(W * 0.16, H); g.closePath(); g.fill();
    g.restore();
    // 멀리언(1.6 m) — 밝은 알루미늄 날 + 그림자
    for (var x = 0; x <= W; x += W / 8) {
      g.fillStyle = 'rgba(218,232,214,0.42)';
      g.fillRect(x - 1.5, 0, 3, H);
      g.fillStyle = 'rgba(14,32,24,0.35)';
      g.fillRect(x + 1.5, 0, 2, H);
    }
    // 층 슬래브 띠(0.4 m)
    g.fillStyle = 'rgba(196,214,196,0.45)';
    g.fillRect(0, H - 32, W, 32);
    g.fillStyle = 'rgba(12,30,22,0.5)';
    g.fillRect(0, H - 36, W, 4);
    return c;
  }

  /* ── 1784 트리플 스킨(실버 세로 핀) ────────────────── */
  function silverCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(71);
    // 한 장 = 2.4 m × 3.2 m
    var grd = g.createLinearGradient(0, 0, 0, S);
    grd.addColorStop(0, '#c3c6c5');
    grd.addColorStop(1, '#adb1b1');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    // 세로 핀(전동 수직 루버) — 3px 간격
    for (var x = 0; x < S; x += 4) {
      var v = r();
      g.fillStyle = v < 0.55 ? 'rgba(255,255,255,0.30)' : 'rgba(92,98,100,0.26)';
      g.fillRect(x, 0, 1.6, S - 10);
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.fillRect(x + 1.6, 0, 0.9, S - 10);
    }
    // 층 슬래브 띠
    g.fillStyle = 'rgba(128,132,133,0.85)';
    g.fillRect(0, S - 10, S, 10);
    // 베이 경계
    g.fillStyle = 'rgba(120,124,126,0.45)';
    g.fillRect(0, 0, 3, S);
    g.fillRect(S - 3, 0, 3, S);
    return c;
  }

  /* ── 저층 상가(포디움) ─────────────────────────────── */
  function shopCanvas() {
    var W = 512, H = 256, c = cv(W, H), g = c.getContext('2d'), r = rngFactory(97);
    // 한 장 = 12.8 m × 6.4 m (상가 2개 층)
    g.fillStyle = '#8b8378';
    g.fillRect(0, 0, W, H);
    // 1층 쇼윈도
    for (var i = 0; i < 6; i++) {
      var x = 6 + i * (W - 12) / 6, w = (W - 12) / 6 - 6;
      g.fillStyle = '#5f6a6b';
      g.fillRect(x, H * 0.46, w, H * 0.44);
      var gg = g.createLinearGradient(x, H * 0.46, x, H * 0.9);
      gg.addColorStop(0, 'rgba(160,175,175,0.55)');
      gg.addColorStop(1, 'rgba(70,80,80,0.75)');
      g.fillStyle = gg;
      g.fillRect(x, H * 0.46, w, H * 0.44);
      // 실내 불빛(아주 옅게)
      g.fillStyle = 'rgba(240,232,210,' + (0.06 + r() * 0.1) + ')';
      g.fillRect(x + 4, H * 0.55, w - 8, H * 0.2);
      // 상점 간판 띠
      var sign = [0xb6ad9c, 0xa89f8e, 0x9d968a, 0xb0a696][Math.floor(r() * 4)];
      g.fillStyle = hex(sign);
      g.fillRect(x, H * 0.32, w, H * 0.13);
      g.fillStyle = 'rgba(90,84,74,0.45)';
      g.fillRect(x + 6, H * 0.36, w * 0.45, H * 0.05);
    }
    // 2층 창
    for (var j = 0; j < 4; j++) {
      var x2 = 14 + j * (W - 28) / 4;
      g.fillStyle = '#6d7778';
      g.fillRect(x2, H * 0.08, (W - 28) / 4 - 14, H * 0.17);
      g.fillStyle = 'rgba(220,214,200,0.35)';
      g.fillRect(x2 + 2, H * 0.08, 4, H * 0.17);
    }
    // 캐노피
    g.fillStyle = 'rgba(70,66,60,0.5)';
    g.fillRect(0, H * 0.29, W, 5);
    speckle(g, W, H, 1400, 12, r, 0.05);
    return c;
  }

  /* ── 연석(경계석) — 1 m 화강석 한 장 ─────────────────── */
  function curbCanvas() {
    var S = 128, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(107);
    g.fillStyle = '#cec8bb';
    g.fillRect(0, 0, S, S);
    for (var i = 0; i < 520; i++) {
      var v = Math.round(178 + r() * 46);
      g.fillStyle = 'rgba(' + v + ',' + (v - 3) + ',' + (v - 11) + ',' + (0.2 + r() * 0.3) + ')';
      g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r());
    }
    // 위에서 본 모서리 — 안쪽을 살짝 밝게, 바깥 줄눈은 어둡게
    var grd = g.createLinearGradient(0, 0, 0, S);
    grd.addColorStop(0, 'rgba(255,255,255,0.16)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    grd.addColorStop(1, 'rgba(90,84,74,0.16)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(120,113,101,0.85)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 1.5); g.lineTo(S, 1.5); g.stroke();   // 1 m 마다 줄눈
    g.strokeStyle = 'rgba(120,113,101,0.45)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(1, 0); g.lineTo(1, S); g.stroke();
    return c;
  }

  /* ── 공개공지 보행 타일 — 1.6 m 한 장, 큰 타일 4장 ────── */
  function plazaCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(109);
    var tones = ['#c6c1b4', '#c2bdb0', '#c9c4b7', '#bfbaad'];
    g.fillStyle = '#b9b4a7';
    g.fillRect(0, 0, S, S);
    for (var ty = 0; ty < 2; ty++) {
      for (var tx = 0; tx < 2; tx++) {
        g.fillStyle = tones[(ty * 2 + tx) % 4];
        g.fillRect(tx * S / 2 + 2, ty * S / 2 + 2, S / 2 - 4, S / 2 - 4);
      }
    }
    // 타일 안 미세 결 + 광장 포장의 잔 자국
    for (var i = 0; i < 900; i++) {
      var v = Math.round(170 + r() * 50);
      g.fillStyle = 'rgba(' + v + ',' + (v - 4) + ',' + (v - 13) + ',' + (0.1 + r() * 0.18) + ')';
      g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
    }
    g.strokeStyle = 'rgba(128,121,108,0.55)';
    g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
    g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.stroke();
    return c;
  }

  /* ── 단지 포장 — 2.4 m 한 장, 0.6 × 0.3 m 블록 엇갈림 ──── */
  function blockPaveCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(113);
    var bw = S / 4, bh = S / 8;                 // 0.6 m × 0.3 m
    g.fillStyle = '#a9a49a';
    g.fillRect(0, 0, S, S);
    var tones = ['#b4afa4', '#aaa59a', '#b8b3a7', '#a5a096', '#b0aba0'];
    for (var row = 0; row < 8; row++) {
      var off = (row % 2) * bw / 2;
      for (var col = -1; col < 5; col++) {
        g.fillStyle = tones[Math.floor(r() * tones.length)];
        g.fillRect(col * bw + off + 1, row * bh + 1, bw - 2, bh - 2);
      }
    }
    for (var i = 0; i < 1200; i++) {
      var v = Math.round(150 + r() * 60);
      g.fillStyle = 'rgba(' + v + ',' + (v - 5) + ',' + (v - 14) + ',' + (0.08 + r() * 0.14) + ')';
      g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
    }
    return c;
  }

  /* ── 주거 외벽 — 화이트·쿨 라이트그레이 석재 + 차콜 창 그리드 ───────
     실물 사진 대조: 누런 베이지 바탕에 까만 점이 박힌 톤이 아니라
     밝은 흰색~쿨그레이 벽체에 진한 차콜/네이비 유리창이 격자로 반복된다.
     한 장 = 12.8 m × 12.8 m (4베이 × 4층), variant 2 는 세로 전면창이 섞인 타입. */
  function apartmentCanvas(seed, variant) {
    var S = 512, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(seed || 83);
    g.fillStyle = variant === 2 ? '#e4e7e8' : '#eef0f1';
    g.fillRect(0, 0, S, S);
    // 석재 패널 결 — 아주 옅게
    g.strokeStyle = 'rgba(170,178,182,0.15)';
    g.lineWidth = 2;
    for (var i = 1; i < 8; i++) {
      g.beginPath(); g.moveTo(i * S / 8, 0); g.lineTo(i * S / 8, S); g.stroke();
    }
    var cell = S / 4;
    for (var cy = 0; cy < 4; cy++) {
      for (var cx = 0; cx < 4; cx++) {
        var x0 = cx * cell, y0 = cy * cell;
        // 층 슬래브 — 흰 띠 + 아래 그림자
        g.fillStyle = '#f7f8f8';
        g.fillRect(x0, y0 + cell - 13, cell, 9);
        g.fillStyle = 'rgba(150,160,166,0.30)';
        g.fillRect(x0, y0 + cell - 4, cell, 4);
        var kind = r();
        if (kind < 0.40) {
          // 거실 — 폭 넓은 차콜 창
          var w = cell * (variant === 2 ? 0.70 : 0.62), h = cell * 0.50;
          var wx = x0 + (cell - w) / 2, wy = y0 + cell * 0.14;
          g.fillStyle = '#f7f8f8';
          g.fillRect(wx - 5, wy - 5, w + 10, h + 10);
          var gg = g.createLinearGradient(0, wy, 0, wy + h);
          gg.addColorStop(0, '#41525f');
          gg.addColorStop(1, '#27333d');
          g.fillStyle = gg;
          g.fillRect(wx, wy, w, h);
          g.fillStyle = 'rgba(176,196,208,0.14)';
          g.beginPath(); g.moveTo(wx, wy + h); g.lineTo(wx + w * 0.5, wy); g.lineTo(wx + w * 0.7, wy); g.lineTo(wx + w * 0.16, wy + h); g.closePath(); g.fill();
          g.fillStyle = 'rgba(232,238,240,0.55)';
          g.fillRect(wx + w / 2 - 1.5, wy, 3, h);
          g.fillStyle = 'rgba(196,204,208,0.7)';
          g.fillRect(wx - 6, wy + h + 5, w + 12, 5);
        } else if (kind < 0.74) {
          // 발코니 — 유리 난간 + 차콜 배경
          var bw = cell * 0.66, bh = cell * 0.34;
          var bx = x0 + (cell - bw) / 2, by = y0 + cell * 0.26;
          g.fillStyle = '#2c3943';
          g.fillRect(bx, by, bw, bh);
          g.fillStyle = 'rgba(198,214,222,0.55)';
          g.fillRect(bx, by + bh * 0.28, bw, bh * 0.62);
          g.fillStyle = 'rgba(238,243,245,0.75)';
          for (var b2 = 0; b2 < 3; b2++) g.fillRect(bx, by + bh * (0.3 + b2 * 0.2), bw, 2.5);
          g.fillStyle = '#eef1f2';
          g.fillRect(bx - 5, by + bh, bw + 10, 5);
        } else if (variant === 2 && kind < 0.88) {
          // 세로 전면창 띠 — 위아래로 이어지는 타입
          var w2 = cell * 0.44, wx2 = x0 + (cell - w2) / 2;
          g.fillStyle = '#f7f8f8';
          g.fillRect(wx2 - 5, y0 + 6, w2 + 10, cell - 26);
          var g2 = g.createLinearGradient(0, y0 + 8, 0, y0 + cell - 22);
          g2.addColorStop(0, '#5d7282');
          g2.addColorStop(1, '#26333e');
          g.fillStyle = g2;
          g.fillRect(wx2, y0 + 8, w2, cell - 30);
          g.fillStyle = 'rgba(190,206,214,0.16)';
          g.fillRect(wx2, y0 + 8, w2 * 0.35, cell - 30);
        } else {
          // 작은 창(욕실·주방)
          var sw = cell * 0.26, sh = cell * 0.24;
          var sx = x0 + cell * 0.2, sy = y0 + cell * 0.2;
          g.fillStyle = '#f7f8f8';
          g.fillRect(sx - 4, sy - 4, sw + 8, sh + 8);
          g.fillStyle = '#33414c';
          g.fillRect(sx, sy, sw, sh);
          g.fillStyle = 'rgba(186,204,214,0.18)';
          g.fillRect(sx + 2, sy + 2, sw * 0.4, sh - 4);
        }
      }
    }
    return c;
  }

  /* ── 늘푸른초·중학교 — 적갈색 벽돌 + 베이지 수평 창 띠 ─────────────
     한 장 = 12.8 m × 6.4 m (2개 층). 사진의 학교 건물(적벽돌 + 베이지 창틀)을 따른다. */
  function schoolCanvas() {
    var W = 512, H = 256, c = cv(W, H), g = c.getContext('2d'), r = rngFactory(131);
    g.fillStyle = '#9c5b46';
    g.fillRect(0, 0, W, H);
    var bh = 10;
    for (var row = 0; row < H / bh; row++) {
      var off = (row % 2) * 12;
      for (var col = -1; col < 17; col++) {
        var v = r();
        g.fillStyle = v < 0.4 ? 'rgba(170,106,84,0.55)'
          : (v < 0.75 ? 'rgba(134,74,56,0.45)' : 'rgba(188,126,100,0.4)');
        g.fillRect(col * 24 + off + 1, row * bh + 1, 22, bh - 2);
      }
    }
    g.fillStyle = 'rgba(206,196,178,0.20)';
    for (var ry = 0; ry < H; ry += bh) g.fillRect(0, ry, W, 1);
    // 수평 창 띠 2줄 — 베이지 테두리 + 짙은 유리
    [H * 0.20, H * 0.66].forEach(function (wy) {
      var wh = H * 0.22;
      g.fillStyle = '#ded3bb';
      g.fillRect(0, wy, W, wh);
      g.fillStyle = '#37474b';
      g.fillRect(0, wy + 7, W, wh - 14);
      g.fillStyle = 'rgba(198,214,214,0.16)';
      g.fillRect(0, wy + 7, W, (wh - 14) * 0.35);
      for (var mx = 0; mx < W; mx += 64) {
        g.fillStyle = '#ded3bb';
        g.fillRect(mx, wy + 7, 5, wh - 14);
      }
    });
    return c;
  }

  /* ── 상가·근린생활 외벽 4종 — 적벽돌 / 밝은 석재 / 모던 차콜 / 우드+화이트 ──
     한 장 = 12.8 m × 12.8 m. 같은 베이지 상자로 보이지 않도록 창 비율과 결을 가른다. */
  function shopFacadeCanvas(kind, seed) {
    var S = 512, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(seed || 137);
    var F = {
      brick: { base: '#b0705a', joint: 'rgba(126,74,58,0.55)', frame: '#f0e9dc', glass: '#2f3d46' },
      stone: { base: '#d7d4cb', joint: 'rgba(158,156,148,0.5)', frame: '#f6f4ee', glass: '#33424c' },
      charcoal: { base: '#4c5154', joint: 'rgba(28,32,34,0.5)', frame: '#8b9296', glass: '#61707a' },
      wood: { base: '#b28a62', joint: 'rgba(120,88,60,0.45)', frame: '#f4f1ea', glass: '#2e3c46' }
    }[kind] || { base: '#d7d4cb', joint: 'rgba(158,156,148,0.5)', frame: '#f6f4ee', glass: '#33424c' };
    g.fillStyle = F.base;
    g.fillRect(0, 0, S, S);
    if (kind === 'brick') {
      for (var row = 0; row < 40; row++) {
        var off = (row % 2) * 16;
        for (var col = -1; col < 17; col++) {
          var v = r();
          g.fillStyle = v < 0.4 ? 'rgba(198,130,106,0.5)'
            : (v < 0.75 ? 'rgba(142,84,66,0.42)' : 'rgba(152,98,76,0.36)');
          g.fillRect(col * 32 + off + 1, row * 12.8 + 1, 30, 11);
        }
      }
    } else if (kind === 'wood') {
      for (var wx = 0; wx < S; wx += 14) {
        g.fillStyle = 'rgba(214,178,138,' + (0.08 + r() * 0.16) + ')';
        g.fillRect(wx, 0, 11, S);
        g.fillStyle = 'rgba(92,64,42,0.30)';
        g.fillRect(wx + 11, 0, 3, S);
      }
    } else {
      g.strokeStyle = F.joint;
      g.lineWidth = 3;
      for (var py = 0; py < S; py += 64) { g.beginPath(); g.moveTo(0, py); g.lineTo(S, py); g.stroke(); }
      for (var px2 = 0; px2 < S; px2 += 128) { g.beginPath(); g.moveTo(px2, 0); g.lineTo(px2, S); g.stroke(); }
    }
    var type = kind === 'brick' ? 0 : (kind === 'charcoal' ? 2 : 1);
    var cellH = S / 4;
    for (var fy = 0; fy < 4; fy++) {
      if (type === 0) {
        // 적벽돌 — 3연창과 흰 창틀
        for (var bx = 0; bx < 3; bx++) {
          var w0 = 92, xw = 26 + bx * 168, yw = fy * cellH + cellH * 0.24, h0 = cellH * 0.44;
          g.fillStyle = F.frame; g.fillRect(xw - 7, yw - 7, w0 + 14, h0 + 14);
          g.fillStyle = F.glass; g.fillRect(xw, yw, w0, h0);
          g.fillStyle = 'rgba(190,208,216,0.16)'; g.fillRect(xw, yw, w0, h0 * 0.32);
          g.fillStyle = 'rgba(226,232,234,0.7)'; g.fillRect(xw + w0 / 2 - 2, yw, 4, h0);
          g.fillStyle = 'rgba(96,72,60,0.5)'; g.fillRect(xw - 10, yw + h0 + 7, w0 + 20, 5);
        }
      } else if (type === 1) {
        // 석재·우드 — 세로로 긴 창
        for (var vx = 0; vx < 6; vx++) {
          var w1 = 44, x1 = 18 + vx * 84, y1 = fy * cellH + cellH * 0.16, h1 = cellH * 0.62;
          g.fillStyle = F.frame; g.fillRect(x1 - 5, y1 - 5, w1 + 10, h1 + 10);
          g.fillStyle = F.glass; g.fillRect(x1, y1, w1, h1);
          g.fillStyle = 'rgba(188,206,214,0.14)'; g.fillRect(x1, y1, w1 * 0.4, h1);
        }
      } else {
        // 차콜 — 가로 띠창
        var wy2 = fy * cellH + cellH * 0.3, wh2 = cellH * 0.36;
        g.fillStyle = F.frame; g.fillRect(0, wy2 - 6, S, wh2 + 12);
        g.fillStyle = F.glass; g.fillRect(0, wy2, S, wh2);
        g.fillStyle = 'rgba(198,214,222,0.16)'; g.fillRect(0, wy2, S, wh2 * 0.4);
        for (var mx2 = 0; mx2 < S; mx2 += 72) { g.fillStyle = F.frame; g.fillRect(mx2, wy2, 4, wh2); }
      }
      g.fillStyle = kind === 'charcoal' ? 'rgba(78,86,90,0.85)' : 'rgba(238,238,232,0.55)';
      g.fillRect(0, (fy + 1) * cellH - 8, S, 8);
    }
    return c;
  }

  /* ── NAVER 워드마크 — 흰 글자, 투명 배경(파사드 상단에 붙인다) ──── */
  function logoCanvas() {
    var W = 1024, H = 256, c = cv(W, H), g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 176px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.fillStyle = 'rgba(18,28,34,0.5)';
    g.fillText('NAVER', W / 2 + 5, H / 2 + 14);       // 살짝 눌린 그림자 — 밝은 유리 위에서도 읽히게
    g.fillStyle = '#ffffff';
    g.fillText('NAVER', W / 2, H / 2 + 6);
    var t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    t.anisotropy = 8;
    t.minFilter = T.LinearMipmapLinearFilter;
    return t;
  }

  /* ── 네이버 1784 — 밝은 실버 세로 루버 유리 커튼월 ─────────────────
     실물 사진 대조: 어두운 청회색 줄무늬가 아니라, 밝은 은빛 상자 하나에
     0.6 m 간격의 가는 세로 핀이 흐르고 층마다 얇은 알루미늄 슬래브 띠가 놓인다.
     유리 너머 전동 루버가 은은히 비쳐 세로 결을 만든다. */
  function glass1784Canvas() {
    var W = 512, H = 288, c = cv(W, H), g = c.getContext('2d'), r = rngFactory(71);
    // 한 장 = 6.4 m × 3.6 m(1층)
    var grd = g.createLinearGradient(0, 0, W * 0.5, H);
    grd.addColorStop(0.00, '#9aa8b2');
    grd.addColorStop(0.34, '#8b99a4');
    grd.addColorStop(0.70, '#7e8c97');
    grd.addColorStop(1.00, '#74818c');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    // 유리 너머 전동 루버 — 아주 옅은 세로 결
    for (var lx = 0; lx < W; lx += 10) {
      g.fillStyle = 'rgba(92,112,124,' + (0.05 + r() * 0.05) + ')';
      g.fillRect(lx, 0, 1, H);
    }
    // 베이(0.8 m)별 밝기
    for (var b = 0; b < 8; b++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.02 + r() * 0.05) + ')';
      g.fillRect(b * W / 8, 0, W / 8, H);
    }
    // 하늘 반사 — 사선
    g.save();
    g.globalAlpha = 0.08;
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(-30, H); g.lineTo(W * 0.5, 0); g.lineTo(W * 0.72, 0); g.lineTo(W * 0.12, H); g.closePath(); g.fill();
    g.restore();
    // 세로 핀(0.6 m = 48 px) — 밝은 은빛 날 + 오른쪽 그림자
    for (var x = 0; x < W; x += 48) {
      g.fillStyle = 'rgba(250,252,253,0.92)';
      g.fillRect(x, 0, 4, H - 40);
      g.fillStyle = 'rgba(196,210,218,0.95)';
      g.fillRect(x + 4, 0, 3, H - 40);
      g.fillStyle = 'rgba(92,112,124,0.55)';
      g.fillRect(x + 7, 0, 4, H - 40);
    }
    // 층 슬래브 띠(0.5 m) — 알루미늄 커버
    g.fillStyle = '#b0bcc3';
    g.fillRect(0, H - 40, W, 40);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(0, H - 40, W, 3);
    g.fillStyle = 'rgba(70,86,98,0.7)';
    g.fillRect(0, H - 4, W, 4);
    // 베이 경계 세로 프레임(1.6 m) — 핀보다 조금 두껍게
    for (var mx = 0; mx < W; mx += 128) {
      g.fillStyle = 'rgba(238,244,246,0.55)';
      g.fillRect(mx, 0, 5, H - 40);
      g.fillStyle = 'rgba(132,146,154,0.35)';
      g.fillRect(mx + 5, 0, 3, H - 40);
    }
    return c;
  }

  /* (구) 은빛 수직핀 샘플 — 사용하지 않는다 */
  function silverCanvasLegacy() {
    var W = 240, H = 320, c = cv(W, H), g = c.getContext('2d'), r = rngFactory(71);
    g.fillStyle = '#c2c7c9';
    g.fillRect(0, 0, W, H);
    [0, W / 3, (2 * W) / 3].forEach(function (mx) {
      g.fillStyle = '#c2c7c9';
      g.fillRect(mx, 0, 2.4, H);
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(mx, 0, 1, H);
      g.fillStyle = 'rgba(46,54,60,0.42)';
      g.fillRect(mx + 2.4, 0, 1, H);
    });
    return c;
  }

  /* ── 네이버 1784 저층부 — 타공 메탈 폴딩 패널(Kinetic Facade) ── */
  function kineticCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(127);
    // 한 장 = 2.4 m × 2.4 m. 비스듬한 접힘(0.6 m) + 0.15 m 타공 격자 — 유리와 질감을 가른다
    g.fillStyle = '#8b9194';
    g.fillRect(0, 0, S, S);
    var foldW = S / 4;
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(-0.3);
    g.translate(-S, -S / 2 - 40);
    for (var i = 0; i < 12; i++) {
      var fx = i * foldW;
      var fg = g.createLinearGradient(fx, 0, fx + foldW, 0);
      fg.addColorStop(0, 'rgba(255,255,255,0.22)');
      fg.addColorStop(0.42, 'rgba(255,255,255,0.02)');
      fg.addColorStop(0.58, 'rgba(24,32,38,0.18)');
      fg.addColorStop(1, 'rgba(24,32,38,0.34)');
      g.fillStyle = fg;
      g.fillRect(fx, 0, foldW, S * 2);
      g.fillStyle = 'rgba(244,248,250,0.4)';
      g.fillRect(fx, 0, 2, S * 2);
    }
    g.restore();
    // 타공 — 0.15 m 격자(짝수열 반칸 이동)
    for (var yy = 8; yy < S; yy += 16) {
      var shift = (Math.floor(yy / 16) % 2) * 8;
      for (var xx = 8 + shift; xx < S; xx += 16) {
        g.fillStyle = 'rgba(20,26,32,' + (0.5 + r() * 0.25) + ')';
        g.beginPath(); g.arc(xx, yy, 2.8, 0, 6.283); g.fill();
      }
    }
    return c;
  }

  /* ── 라임스톤 포디움(그린팩토리 저층부) ─────────────── */
  function stoneCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(101);
    // 한 장 = 4 m × 4 m, 1.2 m 줄눈
    g.fillStyle = '#cbc4b4';
    g.fillRect(0, 0, S, S);
    for (var i = 0; i < 900; i++) {
      var v = Math.round(176 + r() * 50);
      g.fillStyle = 'rgba(' + v + ',' + (v - 4) + ',' + (v - 12) + ',' + (0.16 + r() * 0.22) + ')';
      g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r());
    }
    // 가로 줄눈 3줄
    g.strokeStyle = 'rgba(150,142,128,0.9)';
    g.lineWidth = 2.4;
    for (var y = 0; y <= 3; y++) {
      g.beginPath(); g.moveTo(0, y * S / 3); g.lineTo(S, y * S / 3); g.stroke();
    }
    // 세로 줄눈(엇갈림)
    g.lineWidth = 1.4;
    for (var row = 0; row < 3; row++) {
      var off = (row % 2) * S / 6;
      for (var x = 0; x < 3; x++) {
        var px = off + x * S / 3;
        g.beginPath(); g.moveTo(px, row * S / 3); g.lineTo(px, (row + 1) * S / 3); g.stroke();
      }
    }
    return c;
  }

  /* ── 아트리움 유리(층 슬래브가 보이는 커튼월) ──────── */
  function atriumCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d');
    // 한 장 = 3.2 m × 3.2 m
    var grd = g.createLinearGradient(0, 0, S, S);
    grd.addColorStop(0, '#c9d2d1');
    grd.addColorStop(0.6, '#bcc7c7');
    grd.addColorStop(1, '#adb9ba');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(120,128,128,0.55)';
    g.fillRect(0, S - 12, S, 12);              // 층 슬래브
    g.strokeStyle = 'rgba(150,158,158,0.55)';
    g.lineWidth = 2;
    for (var i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.beginPath(); g.moveTo(0, S); g.lineTo(S * 0.6, 0); g.lineTo(S * 0.9, 0); g.lineTo(S * 0.35, S); g.closePath(); g.fill();
    return c;
  }

  /* ── 물결 노멀맵 ───────────────────────────────────── */
  function waterNormalCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d');
    var img = g.createImageData(S, S);
    var d = img.data;
    function h(x, y) {
      var u = x / S * Math.PI * 2, v = y / S * Math.PI * 2;
      return Math.sin(u * 3 + Math.sin(v * 2) * 0.7) * 0.5 +
        Math.sin(v * 4 - u * 1.7) * 0.32 +
        Math.sin((u + v) * 6) * 0.12;
    }
    var strength = 1.5;
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var dx = h(x + 1, y) - h(x - 1, y);
        var dy = h(x, y + 1) - h(x, y - 1);
        var nx = -dx * strength, ny = -dy * strength, nz = 1;
        var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        var i = (y * S + x) * 4;
        d[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round((nz / l * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /* ── 헬리패드 · 로봇 패드 표식 ─────────────────────── */
  function padCanvas(text, ring) {
    var S = 256, c = cv(S, S), g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    g.strokeStyle = ring || 'rgba(245,244,238,0.92)';
    g.lineWidth = 7;
    g.beginPath(); g.arc(S / 2, S / 2, S * 0.42, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3;
    g.beginPath(); g.arc(S / 2, S / 2, S * 0.34, 0, Math.PI * 2); g.stroke();
    g.fillStyle = ring || 'rgba(245,244,238,0.92)';
    g.font = '700 108px -apple-system, "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, S / 2, S / 2 + 4);
    var t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  /* ── 스튜디오 환경광(유리 반사용) ───────────────────── */
  function envCanvas() {
    var W = 512, H = 256, c = cv(W, H), g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0.00, '#f4f5f3');
    grd.addColorStop(0.38, '#eae7e0');
    grd.addColorStop(0.52, '#ded9ce');
    grd.addColorStop(0.56, '#c9c4ba');
    grd.addColorStop(1.00, '#9d988e');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    // 태양(부드러운 하이라이트)
    var sx = W * 0.63, sy = H * 0.22;
    var rg = g.createRadialGradient(sx, sy, 2, sx, sy, 78);
    rg.addColorStop(0, 'rgba(255,255,250,1)');
    rg.addColorStop(0.25, 'rgba(255,252,242,0.75)');
    rg.addColorStop(1, 'rgba(255,250,240,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(sx, sy, 80, 0, Math.PI * 2); g.fill();
    // 하늘 결
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (var i = 0; i < 6; i++) g.fillRect(0, 10 + i * 12, W, 3);
    return c;
  }

  /* ── 생성 ──────────────────────────────────────────── */
  function create(renderer, scene) {
    var aniso = renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy
      ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

    // 환경광 (IBL) — 유리·금속 재질에만 반사로 준다(전역 환경광은 매트한 모형 톤을 날리므로 안 쓴다)
    var env = null;
    try {
      var equi = new T.CanvasTexture(envCanvas());
      equi.mapping = T.EquirectangularReflectionMapping;
      equi.encoding = T.sRGBEncoding;
      var pmrem = new T.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      var rt = pmrem.fromEquirectangular(equi);
      env = rt.texture;
      equi.dispose();
      pmrem.dispose();
    } catch (e) {
      env = null;   // 환경맵을 못 만들면 조명만으로 간다
    }

    var asphaltTex = finish(asphaltCanvas(), 6, 6, { aniso: aniso });
    var paverTex = finish(paverCanvas(), 3, 3, { aniso: aniso });
    var grainTex = finish(grainCanvas(), 9, 9, { aniso: aniso });
    var grassTex = finish(grassCanvas('#7a8a63', false, 41), 9, 9, { aniso: aniso });
    var lawnTex = finish(grassCanvas('#788a5e', true, 43), 7, 7, { aniso: aniso });
    var roofTex = finish(roofCanvas('#8f8c85', 53), 5, 5, { aniso: aniso });
    var roofAptTex = finish(roofCanvas('#a09c93', 59), 5, 5, { aniso: aniso });
    var gfGlassTex = finish(gfGlassCanvas(false), 12.8, 6.4);
    var gfGlassTexB = finish(gfGlassCanvas(true), 12.8, 6.4);
    var silverTex = finish(silverCanvas(), 2.4, 3.2);
    var glass1784Tex = finish(glass1784Canvas(), 6.4, 3.6);
    var kineticTex = finish(kineticCanvas(), 2.4, 2.4);
    var aptTex = finish(apartmentCanvas(83, 1), 12.8, 12.8);
    var aptTex2 = finish(apartmentCanvas(89, 2), 12.8, 12.8);
    var schoolTex = finish(schoolCanvas(), 12.8, 6.4);
    var shopBrickTex = finish(shopFacadeCanvas('brick', 137), 12.8, 12.8);
    var shopStoneTex = finish(shopFacadeCanvas('stone', 139), 12.8, 12.8);
    var shopCharTex = finish(shopFacadeCanvas('charcoal', 149), 12.8, 12.8);
    var shopWoodTex = finish(shopFacadeCanvas('wood', 151), 12.8, 12.8);
    var logoTex = logoCanvas();
    var shopTex = finish(shopCanvas(), 12.8, 6.4);
    var curbTex = finish(curbCanvas(), 1.0, 1.0, { aniso: aniso });
    var plazaTex = finish(plazaCanvas(), 1.6, 1.6, { aniso: aniso });
    var blockPaveTex = finish(blockPaveCanvas(), 2.4, 2.4, { aniso: aniso });
    var stoneTex = finish(stoneCanvas(), 4, 4, { aniso: aniso });
    var atriumTex = finish(atriumCanvas(), 3.2, 3.2, { aniso: aniso });
    var waterNorm = finish(waterNormalCanvas(), 11, 11, { linear: true, aniso: aniso });

    var M = {};
    var aptCache = {};
    function lit(opts) {
      if (env) { opts.envMap = env; }
      return opts;
    }

    M.asphalt = function (color) {
      return new T.MeshStandardMaterial({
        map: asphaltTex, color: color === undefined ? 0xffffff : color,
        roughness: 0.97, metalness: 0.0,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
      });
    };
    M.paver = new T.MeshStandardMaterial({
      map: paverTex, roughness: 0.95, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    M.grain = grainTex;

    M.grass = new T.MeshStandardMaterial({
      map: grassTex, color: 0xafbc9c, roughness: 0.98, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    M.lawn = new T.MeshStandardMaterial({
      map: lawnTex, color: 0xbcc7ab, roughness: 0.98, metalness: 0.0
    });
    // 옥상 정원은 위에서 바로 볕을 받아 밝게 뜨므로 한 단계 가라앉힌 톤을 따로 쓴다
    M.roofLawn = new T.MeshStandardMaterial({
      map: lawnTex, color: 0x77856a, roughness: 0.98, metalness: 0.0
    });
    M.roof = new T.MeshStandardMaterial({
      map: roofTex, color: 0xd9d5cc, roughness: 0.95, metalness: 0.0
    });
    M.roofApt = new T.MeshStandardMaterial({
      map: roofAptTex, color: 0xd8d3c9, roughness: 0.95, metalness: 0.0
    });

    M.gfGlass = new T.MeshStandardMaterial(lit({
      map: gfGlassTex, color: 0xffffff,
      roughness: 0.16, metalness: 0.30, envMapIntensity: 0.85
    }));
    // 상층부 — 하늘을 받아 밝게 뜨는 연두 유리
    M.gfGlassBright = new T.MeshStandardMaterial(lit({
      map: gfGlassTexB, color: 0xffffff,
      roughness: 0.16, metalness: 0.30, envMapIntensity: 0.85
    }));
    // 그린팩토리 상·중·하단 톤 — 아래는 짙은 딥그린, 위는 하늘을 받아 연두
    var gfTintCache = {};
    M.gfGlassTint = function (tint) {
      var key = 't' + tint;
      if (!gfTintCache[key]) {
        gfTintCache[key] = new T.MeshStandardMaterial(lit({
          map: gfGlassTex, color: tint,
          roughness: 0.16, metalness: 0.30, envMapIntensity: 0.85
        }));
      }
      return gfTintCache[key];
    };
    M.gfLouver = new T.MeshStandardMaterial({
      color: 0x4f7a52, roughness: 0.5, metalness: 0.3, envMapIntensity: 0.55,
      vertexColors: true
    });
    M.gfVeil = new T.MeshStandardMaterial(lit({
      map: gfGlassTex, color: 0xdcebe0, roughness: 0.1, metalness: 0.35, envMapIntensity: 1.25,
      transparent: true, opacity: 0.18, depthWrite: false
    }));
    M.silver = new T.MeshStandardMaterial(lit({
      map: silverTex, color: 0xffffff,
      roughness: 0.34, metalness: 0.5, envMapIntensity: 0.8
    }));
    // 1784 — 밝은 실버 세로 루버 유리 커튼월
    M.glass1784 = new T.MeshStandardMaterial(lit({
      map: glass1784Tex, color: 0xccd6dd,
      roughness: 0.46, metalness: 0.22, envMapIntensity: 0.45
    }));
    // 1784 중간 설비·피난층의 어두운 유리 띠
    M.band1784 = new T.MeshStandardMaterial(lit({
      map: atriumTex, color: 0x8b9ba6,
      roughness: 0.2, metalness: 0.5, envMapIntensity: 0.8
    }));
    // 1784 동측 차콜 포디움
    M.charcoalWall = new T.MeshStandardMaterial(lit({
      map: shopCharTex, color: 0x9aa1a5,
      roughness: 0.52, metalness: 0.3, envMapIntensity: 0.8
    }));
    // NAVER 워드마크(파사드 상단)
    M.logo = new T.MeshBasicMaterial({
      map: logoTex, transparent: true, depthWrite: false,
      side: T.DoubleSide, toneMapped: false
    });
    // 1784 저층부 — 타공 메탈 폴딩 패널
    M.kinetic = new T.MeshStandardMaterial(lit({
      map: kineticTex, color: 0xd6dadc,
      roughness: 0.42, metalness: 0.55, envMapIntensity: 0.9
    }));
    // 1784 아트리움 — 진한 청록 유리(안쪽 층 슬래브가 비친다)
    M.atriumDark = new T.MeshStandardMaterial(lit({
      map: atriumTex, color: 0x2f454c,
      roughness: 0.11, metalness: 0.62, envMapIntensity: 1.25,
      transparent: true, opacity: 0.82
    }));
    M.atrium = new T.MeshStandardMaterial(lit({
      map: atriumTex, color: 0xa9b8b6,
      roughness: 0.1, metalness: 0.62, envMapIntensity: 1.1,
      transparent: true, opacity: 0.94
    }));
    M.darkGlass = new T.MeshStandardMaterial(lit({
      map: atriumTex, color: 0x6d787a,
      roughness: 0.14, metalness: 0.6, envMapIntensity: 1.0
    }));
    M.stone = new T.MeshStandardMaterial({
      map: stoneTex, color: 0xffffff, roughness: 0.88, metalness: 0.0
    });
    M.school = new T.MeshStandardMaterial({
      map: schoolTex, color: 0xffffff, roughness: 0.92, metalness: 0.0
    });
    M.roofWhite = new T.MeshStandardMaterial({
      map: roofTex, color: 0xe6e9ea, roughness: 0.94, metalness: 0.0
    });
    M.roofGreen = new T.MeshStandardMaterial({
      map: roofTex, color: 0x7fa06a, roughness: 0.95, metalness: 0.0
    });
    M.shop = new T.MeshStandardMaterial({
      map: shopTex, color: 0xffffff, roughness: 0.9, metalness: 0.0
    });
    // 상가 외벽 4종 — 건물마다 다른 재질로 골라 쓴다
    var shopFamTex = {
      brick: shopBrickTex, stone: shopStoneTex, charcoal: shopCharTex, wood: shopWoodTex
    };
    var shopFamCache = {};
    M.shopFamily = function (kind) {
      var k = shopFamTex[kind] ? kind : 'stone';
      if (!shopFamCache[k]) {
        shopFamCache[k] = new T.MeshStandardMaterial({
          map: shopFamTex[k], color: 0xffffff, roughness: 0.9, metalness: 0.02
        });
      }
      return shopFamCache[k];
    };
    M.curb = new T.MeshStandardMaterial({
      map: curbTex, color: 0xf4efe4, roughness: 0.9, metalness: 0.0
    });
    M.plaza = new T.MeshStandardMaterial({
      map: plazaTex, color: 0xdcd6c9, roughness: 0.93, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    M.blockPave = new T.MeshStandardMaterial({
      map: blockPaveTex, color: 0xc8c2b6, roughness: 0.95, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    M.apt = function (tint, variant) {
      var key = 'a' + (tint === undefined ? 'def' : tint) + '_' + (variant || 1);
      if (!aptCache[key]) {
        aptCache[key] = new T.MeshStandardMaterial({
          map: variant === 2 ? aptTex2 : aptTex,
          color: tint === undefined ? 0xffffff : tint,
          roughness: 0.92, metalness: 0.0
        });
      }
      return aptCache[key];
    };
    M.metal = function (color, rough) {
      return new T.MeshStandardMaterial(lit({
        color: color, roughness: rough === undefined ? 0.55 : rough,
        metalness: 0.35, envMapIntensity: 0.7
      }));
    };
    M.pv = new T.MeshStandardMaterial(lit({
      color: 0x3d4a55, roughness: 0.34, metalness: 0.5, envMapIntensity: 0.8
    }));

    M.waterNormalTex = waterNorm;
    M.water = new T.MeshStandardMaterial(lit({
      color: 0x60808d, roughness: 0.55, metalness: 0.0,
      normalMap: waterNorm, normalScale: new T.Vector2(0.22, 0.22),
      envMapIntensity: 0.4
    }));

    M.pad = function (text) {
      return new T.MeshStandardMaterial({
        map: padCanvas(text), transparent: true, roughness: 0.85,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      });
    };

    M.tex = {
      asphalt: asphaltTex, paver: paverTex, grass: grassTex, lawn: lawnTex,
      roof: roofTex, apt: aptTex, shop: shopTex, stone: stoneTex, silver: silverTex,
      glass1784: glass1784Tex, kinetic: kineticTex,
      curb: curbTex, plaza: plazaTex, blockPave: blockPaveTex,
      gfGlass: gfGlassTex, atrium: atriumTex, water: waterNorm, grain: grainTex
    };
    M.env = env;
    return M;
  }

  return { create: create };
})();
