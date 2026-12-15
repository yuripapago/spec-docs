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

  /* ── 그린팩토리 유리 커튼월 ────────────────────────── */
  function gfGlassCanvas() {
    var S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(67);
    // 한 장 = 3.2 m × 3.2 m (1층 1베이)
    var grd = g.createLinearGradient(0, 0, 0, S);
    grd.addColorStop(0, '#cfdad4');
    grd.addColorStop(0.45, '#c3d0c9');
    grd.addColorStop(1, '#b3c1ba');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    // 불규칙 격자(삼우: 이미지를 잘게 부수는 불규칙 커튼월)
    for (var y = 0; y < 8; y++) {
      for (var x = 0; x < 8; x++) {
        if (r() < 0.34) {
          var a = 0.05 + r() * 0.1;
          g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(96,118,110,' + a + ')';
          g.fillRect(x * S / 8, y * S / 8, S / 8, S / 8);
        }
      }
    }
    // 바닥 슬래브 띠
    g.fillStyle = 'rgba(126,134,128,0.55)';
    g.fillRect(0, S - 9, S, 9);
    // 멀리언
    g.strokeStyle = 'rgba(150,158,152,0.5)';
    g.lineWidth = 2;
    for (var i = 0; i < 4; i++) {
      g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.stroke();
    }
    // 유리 반사 얼룩
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.beginPath(); g.moveTo(0, S); g.lineTo(S * 0.55, 0); g.lineTo(S * 0.85, 0); g.lineTo(S * 0.3, S); g.closePath(); g.fill();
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

  /* ── 아파트 외벽(창·발코니 리듬) ───────────────────── */
  function apartmentCanvas() {
    var S = 512, c = cv(S, S), g = c.getContext('2d'), r = rngFactory(83);
    // 한 장 = 12.8 m × 12.8 m (4베이 × 4층)
    g.fillStyle = '#dcd4c2';
    g.fillRect(0, 0, S, S);
    // 외벽 패널 결
    for (var i = 1; i < 8; i++) {
      g.fillStyle = 'rgba(180,173,159,0.20)';
      g.fillRect(i * S / 8, 0, 1, S);
    }
    var cell = S / 4;
    for (var cy = 0; cy < 4; cy++) {
      for (var cx = 0; cx < 4; cx++) {
        var x0 = cx * cell, y0 = cy * cell;
        // 층 구분 띠(슬래브)
        g.fillStyle = 'rgba(196,188,172,0.9)';
        g.fillRect(x0, y0 + cell - 12, cell, 12);
        var kind = r();
        if (kind < 0.42) {
          // 거실 창 — 넓은 유리
          var w = cell * 0.58, h = cell * 0.46;
          var wx = x0 + (cell - w) / 2, wy = y0 + cell * 0.16;
          g.fillStyle = '#efeade';
          g.fillRect(wx - 4, wy - 4, w + 8, h + 8);
          var gg = g.createLinearGradient(wx, wy, wx, wy + h);
          var tone = 92 + Math.round(r() * 20);
          gg.addColorStop(0, 'rgb(' + (tone + 26) + ',' + (tone + 34) + ',' + (tone + 34) + ')');
          gg.addColorStop(1, 'rgb(' + tone + ',' + (tone + 8) + ',' + (tone + 10) + ')');
          g.fillStyle = gg;
          g.fillRect(wx, wy, w, h);
          g.fillStyle = 'rgba(255,255,255,0.16)';
          g.beginPath(); g.moveTo(wx, wy + h); g.lineTo(wx + w * 0.55, wy); g.lineTo(wx + w * 0.78, wy); g.lineTo(wx + w * 0.2, wy + h); g.closePath(); g.fill();
          g.fillStyle = 'rgba(110,104,92,0.5)';
          g.fillRect(wx + w / 2 - 1, wy, 2, h);
          // 창틀 아래 물받이
          g.fillStyle = 'rgba(160,152,138,0.7)';
          g.fillRect(wx - 6, wy + h + 4, w + 12, 4);
        } else if (kind < 0.78) {
          // 발코니 — 난간 리듬
          var bw = cell * 0.64, bh = cell * 0.30;
          var bx = x0 + (cell - bw) / 2, by = y0 + cell * 0.30;
          g.fillStyle = '#8f8a80';
          g.fillRect(bx, by, bw, bh);
          g.fillStyle = 'rgba(90,96,96,0.85)';
          g.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
          g.fillStyle = '#ddd7c9';
          for (var b = 0; b < 6; b++) {
            g.fillRect(bx, by + b * (bh / 6), bw, 2.4);
          }
          g.fillStyle = 'rgba(120,114,102,0.55)';
          g.fillRect(bx - 4, by + bh, bw + 8, 4);
        } else {
          // 작은 창(욕실·주방)
          var sw = cell * 0.26, sh = cell * 0.22;
          var sx = x0 + cell * 0.18, sy = y0 + cell * 0.2;
          g.fillStyle = '#efeade';
          g.fillRect(sx - 3, sy - 3, sw + 6, sh + 6);
          g.fillStyle = 'rgb(132,142,142)';
          g.fillRect(sx, sy, sw, sh);
          g.fillStyle = 'rgba(255,255,255,0.12)';
          g.fillRect(sx + 3, sy + 3, sw * 0.4, sh - 6);
        }
      }
    }
    speckle(g, S, S, 2600, 14, r, 0.05);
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

  /* ── 네이버 1784 — 트리플 스킨 유리 커튼월 (저반사 유리 + 은빛 수직핀 + 층 슬래브) ── */
  function glass1784Canvas() {
    var W = 240, H = 320, c = cv(W, H), g = c.getContext('2d'), r = rngFactory(71);
    // 한 장 = 2.4 m(베이 3칸) × 3.2 m(1층)
    var grd = g.createLinearGradient(0, 0, W * 0.72, H);
    grd.addColorStop(0.00, '#5b6873');
    grd.addColorStop(0.30, '#4a5762');
    grd.addColorStop(0.64, '#566370');
    grd.addColorStop(1.00, '#44505a');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    // 유리 너머 전동 루버(3 px 주기) — 은은한 세로 결
    for (var x = 0; x < W; x += 3) {
      g.fillStyle = 'rgba(20,28,34,' + (0.14 + r() * 0.14) + ')';
      g.fillRect(x, 0, 1, H);
    }
    // 베이(0.8 m) 별 밝기와 반사 얼룩
    for (var b = 0; b < 3; b++) {
      var bx = b * W / 3;
      g.fillStyle = 'rgba(190,206,216,' + (0.05 + r() * 0.09) + ')';
      g.fillRect(bx, 0, W / 3, H);
      g.save();
      g.beginPath(); g.rect(bx, 0, W / 3, H); g.clip();
      g.fillStyle = 'rgba(228,238,243,' + (0.04 + r() * 0.05) + ')';
      g.beginPath();
      g.moveTo(bx - 10, H); g.lineTo(bx + W / 7, 0);
      g.lineTo(bx + W / 7 + 24, 0); g.lineTo(bx + 14, H);
      g.closePath(); g.fill();
      g.restore();
    }
    // 층 슬래브 — 알루미늄 밴드(위 0.45 m) + 그림자 선
    g.fillStyle = '#9ea5a8';
    g.fillRect(0, 0, W, H * 0.145);
    g.fillStyle = 'rgba(255,255,255,0.32)';
    g.fillRect(0, 0, W, 2);
    g.fillStyle = 'rgba(34,40,44,0.45)';
    g.fillRect(0, H * 0.145 - 3, W, 3);
    // 은빛 수직 핀(트리플 스킨 외피) — 베이 경계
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
    var gfGlassTex = finish(gfGlassCanvas(), 3.2, 3.2, { aniso: aniso });
    var silverTex = finish(silverCanvas(), 2.4, 3.2, { aniso: aniso });
    var glass1784Tex = finish(glass1784Canvas(), 2.4, 3.2, { aniso: aniso });
    var kineticTex = finish(kineticCanvas(), 2.4, 2.4, { aniso: aniso });
    var aptTex = finish(apartmentCanvas(), 12.8, 12.8, { aniso: aniso });
    var shopTex = finish(shopCanvas(), 12.8, 6.4, { aniso: aniso });
    var curbTex = finish(curbCanvas(), 1.0, 1.0, { aniso: aniso });
    var plazaTex = finish(plazaCanvas(), 1.6, 1.6, { aniso: aniso });
    var blockPaveTex = finish(blockPaveCanvas(), 2.4, 2.4, { aniso: aniso });
    var stoneTex = finish(stoneCanvas(), 4, 4, { aniso: aniso });
    var atriumTex = finish(atriumCanvas(), 3.2, 3.2, { aniso: aniso });
    var waterNorm = finish(waterNormalCanvas(), 11, 11, { linear: true, aniso: aniso });

    var M = {};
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
      map: gfGlassTex, color: 0xc4d8c9,
      roughness: 0.16, metalness: 0.55, envMapIntensity: 1.0
    }));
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
    // 1784 — 저반사 청회색 유리 커튼월(은빛 핀·알루미늄 슬래브가 텍스처에 들어 있다)
    M.glass1784 = new T.MeshStandardMaterial(lit({
      map: glass1784Tex, color: 0xffffff,
      roughness: 0.17, metalness: 0.52, envMapIntensity: 1.2
    }));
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
    M.shop = new T.MeshStandardMaterial({
      map: shopTex, color: 0xffffff, roughness: 0.9, metalness: 0.0
    });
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
    M.apt = function (tint) {
      return new T.MeshStandardMaterial({
        map: aptTex, color: tint === undefined ? 0xffffff : tint,
        roughness: 0.92, metalness: 0.0
      });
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
