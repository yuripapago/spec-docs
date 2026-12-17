/* ============================================================================
   pixel.js — ai-chat-room 2.5D 픽셀 오피스 시안 공용 드로잉 라이브러리
   모든 좌표는 '논리 픽셀'. 캔버스는 작게 잡고 CSS 로 확대(image-rendering:pixelated).
   imageSmoothingEnabled = false 로 항상 선명한 픽셀아트.
   ========================================================================== */
(function (global) {
  'use strict';

  /* ───────────── 기본 유틸 ───────────── */
  function R(g, x, y, w, h, c) {
    if (w <= 0 || h <= 0) return;
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function trapLR(g, xl0, xr0, xl1, xr1, y0, y1, c) {
    var n = Math.max(1, Math.round(y1 - y0));
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0 : i / (n - 1);
      var xl = Math.round(xl0 + (xl1 - xl0) * t), xr = Math.round(xr0 + (xr1 - xr0) * t);
      R(g, xl, y0 + i, Math.max(1, xr - xl), 1, c);
    }
  }
  function trap(g, cx, y0, y1, w0, w1, c) {
    trapLR(g, cx - w0 / 2, cx + w0 / 2, cx - w1 / 2, cx + w1 / 2, y0, y1, c);
  }
  function line(g, x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy;
    for (var i = 0; i < 400; i++) {
      R(g, x0, y0, 1, 1, c);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  }
  /* 모서리 컷 라운드 사각형(픽셀 느낌) */
  function rr(g, x, y, w, h, c, cut) {
    cut = cut == null ? 1 : cut;
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    R(g, x + cut, y, w - cut * 2, h, c);
    R(g, x, y + cut, w, h - cut * 2, c);
  }
  /* 문자열 마스크 스프라이트. 외곽선은 자동 1px. */
  function sprite(g, rows, map, ox, oy, outline, s) {
    s = s || 1;
    var h = rows.length, w = 0, i;
    for (i = 0; i < h; i++) w = Math.max(w, rows[i].length);
    function at(x, y) {
      if (x < 0 || y < 0 || x >= w || y >= h) return '.';
      var c = rows[y][x];
      return (c === undefined || c === ' ') ? '.' : c;
    }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var ch = at(x, y);
        if (ch === '.') continue;
        var edge = at(x - 1, y) === '.' || at(x + 1, y) === '.' || at(x, y - 1) === '.' || at(x, y + 1) === '.';
        R(g, ox + x * s, oy + y * s, s, s, edge && outline ? outline : (map[ch] || '#ff00ff'));
      }
    }
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shadow(g, cx, by, w, a) {
    g.globalAlpha = a == null ? 0.32 : a;
    R(g, cx - w / 2, by - 1, w, 3, '#120c20');
    g.globalAlpha = (a == null ? 0.32 : a) * 0.5;
    R(g, cx - w / 2 + 2, by + 2, w - 4, 2, '#120c20');
    g.globalAlpha = 1;
  }
  function glow(g, cx, cy, r, color, a) {
    var grd = g.createRadialGradient(cx, cy, 1, cx, cy, r);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a == null ? 0.5 : a;
    g.fillStyle = grd;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  /* ───────────── 팔레트 ───────────── */
  var C = {
    // 벽
    wall0: '#221b3d', wall1: '#2d2550', wall2: '#342b5b', wall3: '#3b3166',
    wallSeam: 'rgba(12,8,26,.35)', wallHi: 'rgba(255,255,255,.045)', wallLow: '#1c1634',
    base: '#231b3e', baseHi: '#4a3d78', crown: '#463a70',
    // 바닥
    floor0: '#3f3462', floor1: '#463a6b', floor2: '#4e4175', floorSeam: 'rgba(16,10,32,.22)',
    floorHi: 'rgba(255,255,255,.03)',
    rug: '#584a89', rugHi: '#655399', rugLo: '#4a3d75', rugTrim: '#8d79c6',
    // 나무
    wood: '#c98a52', woodHi: '#e8b279', woodLo: '#a06a38', woodF: '#8f5c30', woodFD: '#6f4623',
    woodL: '#d99a5f', leg: '#54341b',
    // 금속·유리
    metal: '#9d97c4', metalHi: '#bdb8de', metalD: '#6b6590',
    steel: '#c9d4e4', steelD: '#93a4bf', steelL: '#eef3fa',
    glass: '#2b4666', glassHi: '#3f6188', glassLo: '#1d3149', glassTint: 'rgba(150,220,255,.06)',
    frame: '#ded6c2', frameD: '#a99f88', frameS: '#f2ecdd',
    // 자연
    leaf: '#3ba86c', leafHi: '#57c98c', leafLo: '#2a7a4d', leafD: '#1f5c3a',
    pot: '#a9613d', potHi: '#c7804f', potD: '#7d452b', soil: '#4a2f1e',
    // 화면·조명
    screen: '#0a101d', screenOn: '#12414f', mint: '#6fe3c0', mintD: '#2a9c86',
    gold: '#ffd166', goldD: '#c9a13c', pink: '#ff92c6', violet: '#9a8bff', coral: '#ff8a6b',
    paper: '#f6f0e2', paperD: '#d8ceba', ink: '#241a2e',
    shadow: 'rgba(12,7,24,.38)'
  };

  /* ───────────── 벽 ───────────── */
  function wall(g, W, wallH) {
    R(g, 0, 0, W, wallH, C.wall1);
    // 위에서 내려오는 그라데이션 밴드
    var bands = [[0, 0.10, C.wall0], [0.10, 0.36, C.wall1], [0.36, 0.62, C.wall2], [0.62, 1, C.wall3]];
    for (var i = 0; i < bands.length; i++) {
      R(g, 0, Math.round(wallH * bands[i][0]), W, Math.round(wallH * (bands[i][1] - bands[i][0])), bands[i][2]);
    }
    // 세로 패널 이음
    for (var x = 10; x < W; x += 26) {
      R(g, x, 0, 1, wallH - 6, C.wallSeam);
      R(g, x + 1, 0, 1, wallH - 6, C.wallHi);
    }
    // 상단 몰딩
    R(g, 0, 0, W, 3, C.wallLow);
    R(g, 0, 3, W, 1, C.crown);
    // 걸레받이
    R(g, 0, wallH - 5, W, 5, C.base);
    R(g, 0, wallH - 5, W, 1, C.baseHi);
    R(g, 0, wallH - 1, W, 1, '#100b20');
    // 벽 전체에 은은한 빛 번짐
    glow(g, W * 0.5, wallH * 0.55, W * 0.55, 'rgba(120,150,255,0.05)', 1);
  }

  function floorPlanks(g, W, H, y0) {
    R(g, 0, y0, W, H - y0, C.floor1);
    var deep = H - y0;
    // 깊이 밴드(가까울수록 넓게)
    for (var i = 0; i < 7; i++) {
      var t = i / 7;
      var yy = y0 + Math.round(deep * t * t * 0.98);
      if (i % 2 === 0) R(g, 0, yy, W, 2, C.floorHi);
      R(g, 0, yy, W, 1, C.floorSeam);
    }
    // 원근 세로 이음
    var vpx = W / 2;
    for (var k = -7; k <= 7; k++) {
      var xb = vpx + k * (W / 11);
      var xt = vpx + (xb - vpx) * 0.42;
      line(g, xt, y0, xb, H, C.floorSeam);
    }
    // 벽에 붙은 그림자
    g.globalAlpha = 0.35;
    R(g, 0, y0, W, 4, '#120c22');
    g.globalAlpha = 1;
    // 창문 빛 웅덩이
    glow(g, W * 0.26, y0 + deep * 0.35, W * 0.34, 'rgba(150,210,255,0.07)', 1);
  }

  function rug(g, cx, cy, w, h) {
    cx = Math.round(cx); cy = Math.round(cy); w = Math.round(w); h = Math.round(h);
    var x = cx - w / 2, y = cy - h / 2;
    R(g, x + 2, y, w - 4, h, C.rugLo);
    R(g, x, y + 2, w, h - 4, C.rugLo);
    R(g, x + 2, y + 2, w - 4, h - 4, C.rug);
    R(g, x + 4, y + 3, w - 8, 1, C.rugHi);
    R(g, x + 4, y + h - 4, w - 8, 1, C.rugLo);
    // 테두리
    for (var i = 0; i < 2; i++) {
      R(g, x + 5 + i, y + 5 + i, w - 10 - i * 2, 1, C.rugTrim);
      R(g, x + 5 + i, y + h - 6 - i, w - 10 - i * 2, 1, C.rugTrim);
      R(g, x + 5 + i, y + 5 + i, 1, h - 10 - i * 2, C.rugTrim);
      R(g, x + w - 6 - i, y + 5 + i, 1, h - 10 - i * 2, C.rugTrim);
    }
    // 다이아 패턴
    g.globalAlpha = 0.16;
    for (var dy = 12; dy < h - 10; dy += 12) {
      for (var dx = 12; dx < w - 10; dx += 12) {
        R(g, x + dx, y + dy, 3, 1, '#ffffff');
        R(g, x + dx + 1, y + dy - 1, 1, 3, '#ffffff');
      }
    }
    g.globalAlpha = 1;
  }

  /* ───────────── 벽 장식 ───────────── */
  function windowBox(g, x, y, w, h, opt) {
    opt = opt || {};
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    // 창틀
    R(g, x - 1, y - 1, w + 2, h + 2, C.frameD);
    R(g, x - 1, y - 1, w + 2, 2, C.frameS);
    // 유리
    R(g, x, y, w, h, C.glassLo);
    R(g, x, y, w, Math.round(h * 0.55), C.glass);
    R(g, x, y + Math.round(h * 0.28), w, Math.round(h * 0.22), C.glassHi);
    // 밤하늘 별
    var rng = mulberry32(7);
    for (var i = 0; i < 9; i++) {
      var sx = x + 3 + Math.floor(rng() * (w - 8)), sy = y + 3 + Math.floor(rng() * (h * 0.4));
      g.globalAlpha = 0.35 + rng() * 0.5;
      R(g, sx, sy, 1, 1, '#eaf4ff');
      g.globalAlpha = 1;
    }
    if (!opt.noCity) {
      // 도시 실루엣
      var baseY = y + h - 4;
      for (var b = 0; b < 7; b++) {
        var bw = 5 + (b * 3) % 6, bh = 4 + ((b * 7) % 9);
        var bx = x + 2 + b * Math.floor((w - 6) / 7);
        R(g, bx, baseY - bh, bw, bh, '#16263c');
        for (var wy = 0; wy < 4; wy++) for (var wx = 0; wx < 2; wx++) {
          if ((b + wy + wx) % 3 === 0) R(g, bx + 1 + wx * 2, baseY - bh + 1 + wy * 2, 1, 1, '#ffd98a');
        }
      }
      // 달
      R(g, x + w - 12, y + 6, 5, 5, '#f7f0d2');
      R(g, x + w - 13, y + 7, 7, 3, '#f7f0d2');
      R(g, x + w - 11, y + 8, 2, 2, '#e3d9b6');
    }
    // 유리 반사
    g.globalAlpha = 0.10;
    R(g, x + 2, y + 3, 3, h - 8, '#ffffff');
    R(g, x + 7, y + 3, 1, h - 10, '#ffffff');
    g.globalAlpha = 1;
    // 창틀 살
    R(g, x + Math.round(w / 2) - 1, y, 2, h, C.frame);
    R(g, x + Math.round(w / 2) - 1, y, 1, h, C.frameS);
    R(g, x, y + Math.round(h * 0.5) - 1, w, 2, C.frame);
    R(g, x, y + Math.round(h * 0.5) - 1, w, 1, C.frameS);
    // 창턱
    R(g, x - 3, y + h, w + 6, 2, C.frame);
    R(g, x - 3, y + h + 2, w + 6, 1, C.frameD);
    // 창가 식물
    if (opt.sill !== false) {
      plantSmall(g, x + w + 4, y + h + 1, 0.9);
    }
    // 창밖 빛
    glow(g, x + w / 2, y + h / 2, w * 0.8, 'rgba(140,200,255,0.10)', 1);
  }

  function wallScreen(g, x, y, w, h, opt) {
    opt = opt || {};
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    R(g, x - 1, y - 1, w + 2, h + 2, '#12101f');
    R(g, x, y, w, h, C.screen);
    R(g, x + 1, y + 1, w - 2, h - 2, '#0d1a28');
    // 대시보드 느낌 바
    var bars = Math.max(4, Math.round(w / 7));
    for (var i = 0; i < bars; i++) {
      var bh = 3 + ((i * 5) % Math.max(3, h - 10));
      R(g, x + 3 + i * 5, y + h - 3 - bh, 3, bh, i % 4 === 0 ? C.mint : (i % 4 === 1 ? C.violet : '#2d6f7a'));
    }
    R(g, x + 2, y + 2, w - 4, 1, 'rgba(255,255,255,.12)');
    glow(g, x + w / 2, y + h / 2, w * 0.55, 'rgba(90,255,220,0.06)', 1);
    // 벽걸이 암
    R(g, x + Math.round(w / 2) - 2, y + h, 4, 4, '#2a2440');
  }

  function whiteboard(g, x, y, w, h) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    R(g, x - 1, y - 1, w + 2, h + 2, C.frameD);
    R(g, x, y, w, h, '#e9e6dc');
    R(g, x, y + h - 2, w, 2, '#cfc9bb');
    // 스티키
    var cols = [C.gold, C.mint, C.pink, C.coral];
    var n = 0;
    for (var ry = 0; ry < 2; ry++) for (var rx = 0; rx < 3; rx++) {
      var sx = x + 4 + rx * Math.floor((w - 10) / 3), sy = y + 4 + ry * Math.floor((h - 10) / 2);
      R(g, sx, sy, 6, 6, cols[n % 4]);
      R(g, sx + 1, sy + 2, 4, 1, 'rgba(0,0,0,.18)');
      n++;
    }
    // 마커 자국
    R(g, x + Math.round(w * 0.62), y + h - 8, Math.round(w * 0.3), 1, '#8fa4c9');
    R(g, x + Math.round(w * 0.62), y + h - 6, Math.round(w * 0.2), 1, '#8fa4c9');
  }

  function shelf(g, x, y, w, h) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    R(g, x, y, w, h, C.woodF);
    R(g, x, y, w, 2, C.woodHi);
    R(g, x, y + h - 2, w, 2, C.woodFD);
    var rows = 3, rh = Math.floor(h / rows);
    var bookCols = ['#c0503a', '#3f7fae', '#c9a13c', '#6a9d63', '#8d6bb5', '#c46a93'];
    var rng = mulberry32(31);
    for (var r = 1; r < rows; r++) {
      var by = y + r * rh;
      R(g, x + 1, by, w - 2, 2, C.woodHi);
      R(g, x + 1, by + 2, w - 2, 1, C.woodFD);
      // 책
      var bx = x + 2;
      while (bx < x + w - 4) {
        var bw = 2 + Math.floor(rng() * 2), bh2 = rh - 5 - Math.floor(rng() * 2);
        R(g, bx, by - bh2 - 1, bw, bh2, bookCols[Math.floor(rng() * bookCols.length)]);
        R(g, bx, by - bh2 - 1, bw, 1, 'rgba(255,255,255,.22)');
        bx += bw + 1;
      }
    }
    // 화분
    plantSmall(g, x + w - 6, y + 2, 0.6);
  }

  function clock(g, cx, cy, r) {
    cx = Math.round(cx); cy = Math.round(cy);
    R(g, cx - r, cy - r + 1, r * 2, r * 2 - 2, '#f2ecdc');
    R(g, cx - r + 1, cy - r, r * 2 - 2, r * 2, '#f2ecdc');
    R(g, cx - r - 1, cy - r, r * 2 + 2, 2, '#241a2e');
    R(g, cx - r - 1, cy + r - 2, r * 2 + 2, 2, '#241a2e');
    R(g, cx - r, cy - r - 1, 2, 2, '#241a2e');
    R(g, cx + r - 2, cy - r - 1, 2, 2, '#241a2e');
    R(g, cx - 1, cy - r + 2, 1, r - 1, '#3b3050');
    R(g, cx, cy, Math.round(r * 0.6), 1, '#3b3050');
    R(g, cx, cy, 2, 2, '#c0503a');
  }

  function poster(g, x, y, w, h, opt) {
    opt = opt || {};
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    R(g, x - 1, y - 1, w + 2, h + 2, '#1a1428');
    R(g, x, y, w, h, opt.bg || '#3a4f7a');
    R(g, x + 2, y + 2, w - 4, h - 4, opt.bg2 || '#46608f');
    if (opt.star !== false) {
      var cx = Math.round(x + w / 2), cy = Math.round(y + h / 2);
      sprite(g, [
        '...i...',
        '..iii..',
        'iiiiiii',
        '.iiiii.',
        '..iii..',
        '.ii.ii.'
      ], { i: opt.ink || '#ffe9a8' }, cx - 3, cy - 3, null);
    }
    // 포스터 아래 글줄
    R(g, x + Math.round(w * 0.2), y + h - 6, Math.round(w * 0.6), 1, 'rgba(255,255,255,.25)');
    R(g, x + Math.round(w * 0.3), y + h - 4, Math.round(w * 0.4), 1, 'rgba(255,255,255,.18)');
  }

  /* ───────────── 식물·소품 ───────────── */
  function plantSmall(g, cx, by, s) {
    s = s || 1;
    cx = Math.round(cx); by = Math.round(by);
    var pw = Math.round(8 * s), ph = Math.round(6 * s);
    R(g, cx - pw / 2 + 1, by - ph, pw - 2, ph, C.pot);
    R(g, cx - pw / 2, by - ph + 1, pw, ph - 2, C.pot);
    R(g, cx - pw / 2, by - ph + 1, pw, 1, C.potHi);
    R(g, cx - pw / 2 + 1, by - ph + 2, pw - 2, 1, C.soil);
    var leaves = [[-3, -9, 3, 4], [1, -11, 3, 5], [-1, -6, 4, 3], [3, -8, 2, 4]];
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      R(g, cx + l[0] * s, by + l[1] * s, l[2] * s, l[3] * s, i % 2 ? C.leaf : C.leafHi);
    }
    R(g, cx - 1, by - 10 * s, 1, 4 * s, C.leafD);
  }

  function plantBig(g, cx, by, s) {
    s = s || 1;
    cx = Math.round(cx); by = Math.round(by);
    var pw = Math.round(18 * s), ph = Math.round(13 * s);
    shadow(g, cx, by, pw + 6, 0.28);
    R(g, cx - pw / 2 + 2, by - ph, pw - 4, ph, C.potD);
    R(g, cx - pw / 2, by - ph + 2, pw, ph - 4, C.pot);
    R(g, cx - pw / 2, by - ph + 2, pw, 2, C.potHi);
    R(g, cx - pw / 2 + 1, by - ph + 4, pw - 2, 1, C.soil);
    // 잎 다발
    var leaves = [
      [-9, -26, 9, 14, C.leaf], [-1, -34, 10, 18, C.leafHi], [5, -27, 11, 15, C.leaf],
      [-12, -16, 10, 11, C.leafHi], [8, -17, 10, 11, C.leaf], [-5, -22, 7, 12, C.leaf],
      [-8, -13, 8, 8, C.leaf], [4, -12, 8, 9, C.leafHi], [-2, -20, 5, 9, C.leafD]
    ];
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      R(g, cx + l[0] * s, by + l[1] * s, l[2] * s, l[3] * s, l[4]);
      R(g, cx + l[0] * s, by + l[1] * s, Math.max(1, l[2] * s * 0.45), Math.max(1, l[3] * s * 0.35), 'rgba(255,255,255,.12)');
    }
    R(g, cx - 1, by - 12 * s, 2, 12 * s, C.leafD);
  }

  function mug(g, x, y, c) {
    x = Math.round(x); y = Math.round(y);
    R(g, x, y, 4, 4, c || '#efe6d4');
    R(g, x, y, 4, 1, '#fff8ea');
    R(g, x + 4, y + 1, 1, 2, c || '#efe6d4');
    R(g, x + 1, y, 2, 1, '#5b3a1e');
  }
  function papers(g, x, y, seed) {
    var rng = mulberry32(seed || 3);
    for (var i = 0; i < 3; i++) {
      var px = x + Math.floor(rng() * 8) - 4, py = y + Math.floor(rng() * 4);
      R(g, px, py, 5, 4, C.paper);
      R(g, px, py, 5, 1, '#ffffff');
      R(g, px + 1, py + 2, 3, 1, C.paperD);
    }
  }
  function laptop(g, cx, y, on) {
    cx = Math.round(cx); y = Math.round(y);
    R(g, cx - 6, y, 12, 1, '#3a3363');
    R(g, cx - 6, y + 1, 12, 5, '#232a3e');
    R(g, cx - 5, y + 2, 10, 3, on ? '#1c6a72' : '#2a3244');
    if (on) { R(g, cx - 4, y + 3, 4, 1, C.mint); R(g, cx - 4, y + 4, 6, 1, '#8ff8e4'); }
    R(g, cx - 7, y + 6, 14, 2, '#4a4280');
    R(g, cx - 7, y + 6, 14, 1, '#635aa0');
  }

  function monitor(g, cx, y, w, h, on, t) {
    cx = Math.round(cx); y = Math.round(y);
    R(g, cx - 1, y + h, 3, 4, '#2a2440');
    R(g, cx - 5, y + h + 3, 10, 2, '#221d3a');
    R(g, cx - w / 2 - 1, y - 1, w + 2, h + 2, '#12101f');
    R(g, cx - w / 2, y, w, h, '#060b14');
    R(g, cx - w / 2 + 1, y + 1, w - 2, h - 2, on ? C.screenOn : '#111a2a');
    if (on) {
      var tick = Math.floor((t || 0) / 140);
      for (var i = 0; i < Math.max(2, Math.floor(h / 4)); i++) {
        var lw = 4 + ((i * 7 + tick * 3) % Math.max(4, w - 8));
        R(g, cx - w / 2 + 3, y + 3 + i * 4, Math.min(lw, w - 6), 1, i % 3 === 2 ? C.mintD : C.mint);
      }
      glow(g, cx, y + h / 2, w * 0.85, 'rgba(110,255,225,0.10)', 1);
    }
  }

  /* 2.5D 책상 */
  function desk(g, cx, topY, w, depth, opt) {
    opt = opt || {};
    cx = Math.round(cx); topY = Math.round(topY); w = Math.round(w); depth = Math.round(depth);
    var face = Math.round(opt.face || depth * 0.55), legs = opt.legs || 5;
    var flare = opt.flare == null ? 6 : opt.flare;
    var bl = cx - w / 2, br = cx + w / 2;
    var fl = cx - (w + flare) / 2, fr = cx + (w + flare) / 2;
    var surf = topY + depth, base = surf + face + legs;
    // 그림자
    g.globalAlpha = 0.30; R(g, fl - 2, base - 3, w + flare + 4, 7, '#150d20'); g.globalAlpha = 1;
    // 다리
    R(g, fl + 5, surf + face - 1, 4, legs + 2, C.leg);
    R(g, fr - 9, surf + face - 1, 4, legs + 2, C.leg);
    // 상판
    trapLR(g, bl, br, fl, fr, topY, surf, C.wood);
    trapLR(g, bl, bl + 3, fl, fl + 4, topY, surf, 'rgba(90,52,24,.30)');
    trapLR(g, br - 3, br, fr - 4, fr, topY, surf, 'rgba(90,52,24,.24)');
    trapLR(g, bl, br, bl - 1, br + 1, topY, topY + 2, C.woodHi);
    // 나뭇결
    trapLR(g, bl + 5, br - 5, fl + 4, fr - 4, topY + 4, topY + 5, 'rgba(120,70,30,.18)');
    trapLR(g, bl + 11, br - 11, fl + 10, fr - 10, topY + Math.round(depth * 0.55), topY + Math.round(depth * 0.55) + 1, 'rgba(255,220,170,.10)');
    // 앞면
    trapLR(g, fl, fr, fl + 1, fr - 1, surf, surf + face, C.woodF);
    R(g, fl, surf, fr - fl, 1, C.woodFD);
    R(g, fl + 2, surf + 2, fr - fl - 4, 1, 'rgba(255,220,170,.09)');
    // 서랍
    if (opt.drawer !== false && w > 40) {
      var dw = Math.min(20, Math.round(w * 0.22));
      R(g, fl + 6, surf + 3, dw, face - 5, '#8a5729');
      R(g, fl + 7, surf + 4, dw - 2, face - 7, '#ab743a');
      R(g, fl + 6 + Math.round(dw / 2) - 2, surf + 6, 4, 1, '#5d3a1b');
    }
    return { top: topY, surf: surf, face: face, base: base, fl: fl, fr: fr, bl: bl, br: br };
  }

  function chairBack(g, cx, by, c) {
    cx = Math.round(cx); by = Math.round(by);
    R(g, cx - 7, by - 11, 14, 11, '#241f3e');
    R(g, cx - 6, by - 10, 12, 9, c || '#3d3670');
    R(g, cx - 6, by - 10, 12, 1, 'rgba(255,255,255,.14)');
    R(g, cx - 2, by - 1, 4, 4, '#2a2440');
  }
  function chairBase(g, cx, by) {
    cx = Math.round(cx); by = Math.round(by);
    R(g, cx - 1, by - 6, 2, 5, '#2a2440');
    R(g, cx - 6, by - 2, 12, 2, '#2a2440');
    R(g, cx - 7, by, 3, 2, '#1d1832');
    R(g, cx + 4, by, 3, 2, '#1d1832');
  }

  /* ───────────── 캐릭터 ─────────────
     by = 앉은 자리(책상 상판) 기준선. 모두 정면 3/4 시점. */

  var MASK = {
    /* 반짝이 — 노란 별 */
    banjjak: [
      '......yy......',
      '......yy......',
      '.....yyyy.....',
      '.....yyyy.....',
      'yyyyyyyyyyyyyy',
      'yyyyyyyyyyyyyy',
      '.yyyyyyyyyyyy.',
      '..yyyyyyyyyy..',
      '..yyyyyyyyyy..',
      '.yyyyy..yyyyy.',
      '..yyy....yyy..',
      '..yy......yy..'
    ],
    /* 척척이 — 주황 여우 */
    chukchuk: [
      '..y........y..',
      '..yy......yy..',
      '.yyyyyyyyyyyy.',
      '.yyyyyyyyyyyy.',
      '.yyyyyyyyyyyy.',
      '.yyyyyyyyyyyy.',
      '.yywwwwwwwwyy.',
      '.yywwwwwwwwyy.',
      '..wwwwwwwwww..',
      '..rrrrrrrrrr..',
      '.rrrrrrrrrrrr.',
      '.rrrrrrrrrrrr.',
      '.rrrrrrrrrrrr.',
      '.rrrrrrrrrrrr.',
      '..rrrrrrrrrr..'
    ],
    /* 큐 — 작은 로봇 */
    que: [
      '.....aa.....',
      '.....aa.....',
      '.vvvvvvvvvv.',
      '.vvvvvvvvvv.',
      '.vssssssssv.',
      '.vssssssssv.',
      '.vssssssssv.',
      '.vssssssssv.',
      '.vvvvvvvvvv.',
      '..vvvvvvvv..',
      '..vvgvvbvv..',
      '..vvvvvvvv..',
      '...vvvvvv...'
    ],
    /* 있링 — 초록 피클 */
    itring: [
      '....ll....',
      '..llggl...',
      '...gggg...',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '..gggggg..',
      '...gggg...'
    ],
    /* 방장 — 사람 */
    host: [
      '...hhhhhh...',
      '..hhhhhhhh..',
      '..hhhhhhhh..',
      '.hhsssssshh.',
      '.hssssssssh.',
      '.hssssssssh.',
      '.hssssssssh.',
      '.hssssssssh.',
      '..sssmmsss..',
      '..bbbbbbbb..',
      '.bbbbbbbbbb.',
      '.bbbbbbbbbb.',
      '.bbbwwwwbbb.',
      '.bbbwwwwbbb.',
      '.bbbbbbbbbb.',
      '..bbbbbbbb..'
    ]
  };

  var CMAP = {
    banjjak: { y: '#ffd23f', Y: '#ffe98a', d: '#d99f16' },
    chukchuk: { y: '#f2683c', Y: '#ff8a5f', d: '#c14423', w: '#fff3e2', r: '#d24a35', R: '#e75f45' },
    que: { a: '#ffd23f', v: '#c9d4e4', V: '#a9b8cd', s: '#2a3350', g: '#6fe3c0', b: '#ff8a6b' },
    itring: { g: '#75e04c', G: '#8ce46a', d: '#4fae35', l: '#2f7a45' },
    host: { h: '#363643', H: '#4a4a5c', s: '#f2c09a', S: '#dba57d', b: '#3b6fd4', B: '#4f83e6', w: '#eef3fa', m: '#c98b6a' }
  };

  var OL = '#241a2e';

  function blinkAt(t, seed) {
    return ((t * 0.9 + seed) % 5.2) < 0.14;
  }

  function charStar(g, cx, by, t, o) {
    var rows = MASK.banjjak, h = rows.length, w = 14;
    var x = cx - 7, y = by - h;
    sprite(g, rows, CMAP.banjjak, x, y, OL);
    // 음영
    R(g, x + 1, y + 4, 2, 1, CMAP.banjjak.d);
    R(g, x + 1, y + 5, 1, 1, CMAP.banjjak.d);
    R(g, x + 5, y + 1, 1, 3, CMAP.banjjak.Y);
    // 얼굴
    var blink = blinkAt(t, 0.4);
    if (blink) {
      R(g, x + 4, y + 6, 2, 1, OL); R(g, x + 8, y + 6, 2, 1, OL);
    } else {
      R(g, x + 4, y + 5, 2, 2, OL); R(g, x + 8, y + 5, 2, 2, OL);
      R(g, x + 4, y + 5, 1, 1, '#ffffff'); R(g, x + 8, y + 5, 1, 1, '#ffffff');
    }
    g.globalAlpha = 0.55;
    R(g, x + 2, y + 7, 2, 1, '#ff9bb5'); R(g, x + 10, y + 7, 2, 1, '#ff9bb5');
    g.globalAlpha = 1;
    // 입
    if (o && o.talking) {
      var open = Math.sin(t * 12) > 0 ? 2 : 1;
      R(g, x + 6, y + 8, 2, open, '#7c3a4d');
    } else {
      R(g, x + 6, y + 8, 2, 1, '#7c3a4d');
    }
    // 반짝임
    if (Math.sin(t * 2.2) > 0.2) {
      R(g, x + 12, y - 2, 1, 3, '#fff6cf');
      R(g, x + 11, y - 1, 3, 1, '#fff6cf');
    }
  }

  function charFox(g, cx, by, t, o) {
    var rows = MASK.chukchuk, h = rows.length;
    var x = cx - 7, y = by - h;
    sprite(g, rows, CMAP.chukchuk, x, y, OL);
    // 귀 안쪽
    R(g, x + 3, y + 2, 1, 1, '#8c3a22');
    R(g, x + 10, y + 2, 1, 1, '#8c3a22');
    // 이마 하이라이트
    R(g, x + 4, y + 3, 5, 1, CMAP.chukchuk.Y);
    // 눈
    var blink = blinkAt(t, 1.7);
    if (blink) {
      R(g, x + 3, y + 6, 2, 1, OL); R(g, x + 9, y + 6, 2, 1, OL);
    } else {
      R(g, x + 3, y + 5, 2, 2, OL); R(g, x + 9, y + 5, 2, 2, OL);
      R(g, x + 3, y + 5, 1, 1, '#ffffff'); R(g, x + 9, y + 5, 1, 1, '#ffffff');
    }
    // 코·입
    R(g, x + 6, y + 7, 2, 1, '#8c3a22');
    if (o && o.talking) {
      var open = Math.sin(t * 11 + 1) > 0 ? 2 : 1;
      R(g, x + 5, y + 8, 4, open, '#7c3a4d');
    } else {
      R(g, x + 5, y + 8, 2, 1, '#c98b6a');
    }
    g.globalAlpha = 0.4;
    R(g, x + 2, y + 8, 1, 1, '#ff9bb5'); R(g, x + 11, y + 8, 1, 1, '#ff9bb5');
    g.globalAlpha = 1;
    // 셔츠 단추
    R(g, x + 6, y + 11, 1, 1, '#ffd166');
  }

  function charRobot(g, cx, by, t, o) {
    var rows = MASK.que, h = rows.length;
    var x = cx - 6, y = by - h;
    // 안테나 불빛
    glow(g, x + 6, y + 1, 7, 'rgba(255,210,63,0.25)', 1);
    sprite(g, rows, CMAP.que, x, y, OL);
    // 화면 눈
    var blink = blinkAt(t, 2.6);
    if (blink) {
      R(g, x + 3, y + 6, 2, 1, '#6fe3c0'); R(g, x + 7, y + 6, 2, 1, '#6fe3c0');
    } else {
      R(g, x + 3, y + 5, 2, 2, '#6fe3c0'); R(g, x + 7, y + 5, 2, 2, '#6fe3c0');
    }
    // 입
    if (o && o.talking) {
      var open = Math.sin(t * 13) > 0 ? 2 : 1;
      R(g, x + 5, y + 7, 2, open, '#6fe3c0');
    } else {
      R(g, x + 5, y + 7, 2, 1, '#3f8f80');
    }
    // 버튼 점멸
    if (Math.sin(t * 3.1) > 0) R(g, x + 7, y + 10, 1, 1, '#ffd166');
  }

  function charPickle(g, cx, by, t, o) {
    var rows = MASK.itring, h = rows.length;
    var x = cx - 5, y = by - h;
    sprite(g, rows, CMAP.itring, x, y, OL);
    // 세로 하이라이트
    R(g, x + 3, y + 3, 1, 9, 'rgba(255,255,255,.22)');
    R(g, x + 6, y + 4, 1, 8, 'rgba(0,0,0,.10)');
    // 눈
    var blink = blinkAt(t, 3.3);
    if (blink) {
      R(g, x + 3, y + 6, 1, 1, OL); R(g, x + 6, y + 6, 1, 1, OL);
    } else {
      R(g, x + 3, y + 5, 1, 2, OL); R(g, x + 6, y + 5, 1, 2, OL);
    }
    g.globalAlpha = 0.5;
    R(g, x + 2, y + 7, 1, 1, '#ff9bb5'); R(g, x + 7, y + 7, 1, 1, '#ff9bb5');
    g.globalAlpha = 1;
    if (o && o.talking) {
      R(g, x + 4, y + 7, 2, Math.sin(t * 12) > 0 ? 2 : 1, '#3d6b2a');
    } else {
      R(g, x + 4, y + 7, 2, 1, '#3d6b2a');
    }
    // 잎 흔들림
    var sway = Math.sin(t * 1.6) > 0 ? 1 : 0;
    R(g, x + 5 + sway, y - 2, 1, 2, '#4fae62');
  }

  function charHuman(g, cx, by, t, o) {
    var rows = MASK.host, h = rows.length;
    var x = cx - 6, y = by - h;
    sprite(g, rows, CMAP.host, x, y, OL);
    // 머리 하이라이트
    R(g, x + 4, y + 1, 4, 1, '#4a4a5c');
    // 눈
    var blink = blinkAt(t, 4.1);
    if (blink) {
      R(g, x + 3, y + 6, 1, 1, OL); R(g, x + 8, y + 6, 1, 1, OL);
    } else {
      R(g, x + 3, y + 5, 1, 2, OL); R(g, x + 8, y + 5, 1, 2, OL);
    }
    // 입
    if (o && o.talking) {
      R(g, x + 5, y + 7, 2, Math.sin(t * 10) > 0 ? 2 : 1, '#a35a4d');
    } else {
      R(g, x + 5, y + 7, 2, 1, '#a35a4d');
    }
    // 셔츠 하이라이트
    R(g, x + 2, y + 10, 1, 5, 'rgba(255,255,255,.20)');
  }

  var DRAW = {
    banjjak: charStar,
    chukchuk: charFox,
    que: charRobot,
    itring: charPickle,
    host: charHuman
  };
  var BODYW = { banjjak: 14, chukchuk: 14, que: 12, itring: 10, host: 12 };
  var BODYH = { banjjak: 12, chukchuk: 15, que: 13, itring: 14, host: 16 };

  /* 캐릭터를 s배로 확대 — 오프스크린에 1x 로 그린 뒤 픽셀 그대로 늘린다(계단 없는 도트 확대) */
  var BUF = {};
  var BOX = 20, BASE = 18;
  function char2(g, id, cx, by, t, o, s) {
    s = s || 1;
    if (s === 1) { DRAW[id](g, cx, by, t, o); return; }
    var buf = BUF[id];
    if (!buf) {
      buf = BUF[id] = document.createElement('canvas');
      buf.width = BOX; buf.height = BOX;
    }
    var bg = buf.getContext('2d');
    bg.imageSmoothingEnabled = false;
    bg.clearRect(0, 0, BOX, BOX);
    DRAW[id](bg, BOX / 2, BASE, t, o);
    g.imageSmoothingEnabled = false;
    g.drawImage(buf, Math.round(cx - (BOX / 2) * s), Math.round(by - BASE * s), BOX * s, BOX * s);
  }

  /* ───────────── 씬: 회의실 (A) ───────────── */
  function sceneMeeting(g, W, H, opt) {
    opt = opt || {};
    var t = opt.t || 0, cs = opt.charScale || 2;
    var wallH = Math.round(H * (H / W > 0.75 ? 0.33 : 0.34));
    wall(g, W, wallH);

    // 벽 장식 — 폭에 맞춰 겹치지 않게
    var winW = Math.round(W * 0.30), winH = Math.round(wallH * 0.62);
    windowBox(g, Math.round(W * 0.055), Math.round(wallH * 0.16), winW, winH);
    var scW = Math.round(W * 0.22), scH = Math.round(wallH * 0.44);
    wallScreen(g, Math.round(W * 0.39), Math.round(wallH * 0.20), scW, scH, {});
    if (W > 290) {
      whiteboard(g, Math.round(W * 0.66), Math.round(wallH * 0.18), Math.round(W * 0.15), Math.round(wallH * 0.38));
      clock(g, Math.round(W * 0.94), Math.round(wallH * 0.16), 5);
    } else {
      poster(g, Math.round(W * 0.68), Math.round(wallH * 0.19), Math.round(W * 0.13), Math.round(wallH * 0.36), { bg: '#3a4f7a' });
      clock(g, Math.round(W * 0.88), Math.round(wallH * 0.18), 4);
    }
    shelf(g, Math.round(W * 0.86), Math.round(wallH * 0.44), Math.round(W * 0.11), Math.round(wallH * 0.48));

    floorPlanks(g, W, H, wallH);
    var F = H - wallH;
    rug(g, W / 2, wallH + F * 0.54, Math.round(W * 0.86), Math.round(F * 0.96));

    plantBig(g, Math.round(W * 0.04), H - 1, H > 200 ? 1.5 : 0.95);
    plantBig(g, Math.round(W * 0.96), H - 3, H > 200 ? 1.6 : 1.05);

    // 책상·테이블은 바닥 높이(F)에 맞춰 — 어떤 화면비에서도 방이 꽉 차게
    var tw = Math.min(Math.round(W * 0.50), 160);
    var depth = Math.round(F * 0.20), face = Math.round(F * 0.12), legs = Math.max(3, Math.round(F * 0.03));
    var tableTop = wallH + Math.round(F * 0.24);
    var tableBase = tableTop + depth + face + legs;
    var frontFeet = Math.min(H - 4, tableBase + Math.round(F * 0.16));

    // 뒤쪽 참여자 (테이블 뒤) — 발화자는 가운데
    var backY = tableTop + 6;
    var back = [
      { id: 'host', x: Math.round(W / 2 - tw * 0.35), y: backY + 1 },
      { id: 'banjjak', x: Math.round(W / 2), y: backY + 2 },
      { id: 'que', x: Math.round(W / 2 + tw * 0.35), y: backY + 1 }
    ];
    for (var i = 0; i < back.length; i++) {
      chairBack(g, back[i].x, back[i].y + 2, i === 1 ? '#4a4280' : '#3d3670');
      char2(g, back[i].id, back[i].x, back[i].y, t, { talking: opt.speaker === back[i].id }, cs);
    }

    // 테이블 (회의용: 서랍 없음)
    var d = desk(g, W / 2, tableTop, tw, depth, { face: face, legs: legs, flare: Math.round(tw * 0.10), drawer: false });
    var surfY = d.top + Math.round(depth * 0.55);
    laptop(g, W / 2 - tw * 0.04, surfY - 6, true);
    papers(g, d.fl + tw * 0.17, surfY - 3, 12);
    mug(g, d.fl + tw * 0.30, surfY - 4, '#efe6d4');
    mug(g, d.fr - tw * 0.22, surfY - 5, '#ffd166');
    R(g, d.fr - tw * 0.40, surfY - 3, 9, 3, '#f2ecdd');
    R(g, d.fr - tw * 0.40, surfY - 3, 9, 1, '#ffffff');
    plantSmall(g, d.fl + tw * 0.07, surfY - 1, 0.6);
    R(g, W / 2 + tw * 0.28, surfY - 3, 11, 3, '#8d6bb5');
    R(g, W / 2 + tw * 0.28, surfY - 3, 11, 1, '#a98fd0');
    R(g, W / 2 + tw * 0.42, surfY - 4, 5, 4, '#e8607a');

    // 앞쪽 참여자 (테이블 앞, 카메라 쪽)
    var front = [
      { id: 'chukchuk', x: Math.round(W / 2 - tw * 0.32), y: frontFeet },
      { id: 'itring', x: Math.round(W / 2 + tw * 0.32), y: frontFeet - 2 }
    ];
    for (var j = 0; j < front.length; j++) {
      chairBase(g, front[j].x, front[j].y + 1);
      char2(g, front[j].id, front[j].x, front[j].y, t, { talking: opt.speaker === front[j].id }, cs);
    }

    // 바닥 소품 — 커피 카트·상자
    cart(g, Math.round(W * 0.90), wallH + F * 0.30, 0.9);
    if (W > 290) papers(g, Math.round(W * 0.20), H - 12, 55);

    vignette(g, W, H);
    var anchors = {};
    back.forEach(function (c) {
      anchors[c.id] = { x: c.x, y: c.y - BODYH[c.id] * cs, feet: c.y, tag: 'head' };
    });
    front.forEach(function (c) {
      anchors[c.id] = { x: c.x, y: c.y - BODYH[c.id] * cs, feet: c.y, tag: 'feet' };
    });
    anchors.table = { x: W / 2, y: tableTop + depth };
    return anchors;
  }

  /* 커피 카트 (작은 서랍장 + 포트) */
  function cart(g, cx, by, s) {
    s = s || 1;
    cx = Math.round(cx); by = Math.round(by);
    var w = Math.round(16 * s), h = Math.round(14 * s);
    shadow(g, cx, by, w + 4, 0.26);
    R(g, cx - w / 2, by - h, w, h, C.woodF);
    R(g, cx - w / 2, by - h, w, 2, C.woodHi);
    R(g, cx - w / 2, by - h + 2, w, 1, C.woodFD);
    for (var i = 0; i < 2; i++) {
      R(g, cx - w / 2 + 2, by - h + 4 + i * 6 * s, w - 4, 4 * s, '#a97239');
      R(g, cx - 2, by - h + 5 + i * 6 * s, 4, 1, '#5d3a1b');
    }
    // 커피 포트
    R(g, cx + 2, by - h - 5 * s, 5, 5 * s, '#2f2a45');
    R(g, cx + 3, by - h - 4 * s, 3, 2 * s, '#6fe3c0');
    R(g, cx + 7, by - h - 4, 2, 3, '#2f2a45');
    // 컵
    R(g, cx - 5, by - h - 3, 3, 3, '#efe6d4');
  }

  /* ───────────── 씬: 줌 부스 (B) ───────────── */
  function sceneBooth(g, W, H, opt) {
    opt = opt || {};
    var t = opt.t || 0, kind = opt.kind || 'banjjak';
    var cs = opt.charScale || 2;
    var wallH = Math.round(H * 0.57);
    var tint = opt.tint || C.wall2;

    // 벽
    R(g, 0, 0, W, wallH, tint);
    R(g, 0, 0, W, Math.round(wallH * 0.14), 'rgba(0,0,0,.18)');
    R(g, 0, Math.round(wallH * 0.62), W, Math.round(wallH * 0.38), 'rgba(255,255,255,.035)');
    for (var x = 8; x < W; x += 20) R(g, x, 0, 1, wallH - 3, 'rgba(10,7,22,.20)');
    R(g, 0, wallH - 3, W, 3, '#231b3e');
    R(g, 0, wallH - 3, W, 1, '#4a3d78');

    // 부스별 벽 소품
    var py = Math.round(H * 0.05), ph = Math.round(H * 0.25);
    if (opt.prop === 'window') {
      windowBox(g, Math.round(W * 0.07), py, Math.round(W * 0.44), ph, { sill: false });
    } else if (opt.prop === 'screen') {
      wallScreen(g, Math.round(W * 0.09), py, Math.round(W * 0.38), ph, {});
    } else if (opt.prop === 'board') {
      whiteboard(g, Math.round(W * 0.09), py, Math.round(W * 0.38), ph - 2);
    } else {
      poster(g, Math.round(W * 0.11), py, Math.round(W * 0.22), ph, { bg: opt.posterBg || '#3a4f7a' });
    }
    shelf(g, Math.round(W * 0.60), Math.round(H * 0.06), Math.round(W * 0.21), Math.round(H * 0.22));
    poster(g, Math.round(W * 0.63), Math.round(H * 0.33), Math.round(W * 0.14), Math.round(H * 0.14), { bg: '#39406b', star: true });
    plantSmall(g, Math.round(W * 0.13), wallH - 2, 1.1);

    // 바닥
    R(g, 0, wallH, W, H - wallH, C.floor1);
    R(g, 0, wallH, W, 2, '#120c22');
    g.globalAlpha = 0.18;
    for (var k = 0; k < 3; k++) R(g, 0, wallH + 4 + k * 4, W, 1, '#0f0a1e');
    g.globalAlpha = 1;

    // 책상 (화면 아래 1/4)
    var dw = Math.round(W * 0.94);
    var dTop = Math.round(H * 0.68);
    var depth = Math.round(H * 0.08);
    var d = desk(g, W / 2, dTop, dw, depth, {
      face: Math.round(H * 0.11), legs: Math.max(3, Math.round(H * 0.025)),
      flare: Math.round(dw * 0.05), drawer: dw > 120
    });

    // 캐릭터 — 책상 뒤에 앉아 정면
    var cx = Math.round(W * 0.46);
    chairBack(g, cx, dTop + 3, opt.chair || '#3d3670');
    char2(g, kind, cx, dTop + 4, t, { talking: !!opt.speaking }, cs);

    // 모니터 (오른쪽, 화면이 보이게) + 책상 위 소품
    var mw = Math.round(W * 0.26), mh = Math.round(H * 0.15);
    monitor(g, Math.round(W * 0.80), dTop - mh + 3, mw, mh, true, t + (opt.seed || 0) * 300);
    var surfY = d.top + Math.round(depth * 0.5);
    // 키보드
    R(g, cx - 12, surfY - 1, 24, 4, '#2b2440');
    R(g, cx - 11, surfY, 22, 2, '#3a3363');
    for (var kb = 0; kb < 3; kb++) R(g, cx - 9 + kb * 7, surfY, 5, 1, '#5b5398');
    mug(g, Math.round(W * 0.16), surfY - 4, opt.mug || '#efe6d4');
    papers(g, Math.round(W * 0.30), surfY - 2, (opt.seed || 1) * 7);

    // 말하는 중 표시 (따뜻한 빛)
    if (opt.speaking) {
      glow(g, cx, dTop + 6, W * 0.26, 'rgba(255,210,63,0.12)', 1);
    }
    glow(g, Math.round(W * 0.80), dTop - mh / 2, W * 0.20, 'rgba(110,255,225,0.07)', 1);
    vignette(g, W, H);
    return { char: { x: cx, y: dTop + 4 - BODYH[kind] * cs, feet: dTop + 4 }, desk: d, scale: cs };
  }

  /* ───────────── 씬: 오피스 풀씬 (C) ───────────── */
  function sceneOffice(g, W, H, opt) {
    opt = opt || {};
    var t = opt.t || 0, cs = opt.charScale || 2;
    var wide = W > H * 1.15;
    var wallH = Math.round(H * (wide ? 0.32 : 0.29));
    wall(g, W, wallH);

    // ── 벽 장식
    if (wide) {
      var ww = Math.round(W * 0.24), wh = Math.round(wallH * 0.56);
      windowBox(g, Math.round(W * 0.10), Math.round(wallH * 0.16), ww, wh);
      windowBox(g, Math.round(W * 0.38), Math.round(wallH * 0.16), ww, wh);
      whiteboard(g, Math.round(W * 0.65), Math.round(wallH * 0.18), Math.round(W * 0.13), Math.round(wallH * 0.42));
      wallScreen(g, Math.round(W * 0.81), Math.round(wallH * 0.20), Math.round(W * 0.09), Math.round(wallH * 0.34), {});
      shelf(g, Math.round(W * 0.925), Math.round(wallH * 0.34), Math.round(W * 0.055), Math.round(wallH * 0.54));
      clock(g, Math.round(W * 0.72), Math.round(wallH * 0.12), 5);
    } else {
      windowBox(g, Math.round(W * 0.06), Math.round(wallH * 0.15), Math.round(W * 0.44), Math.round(wallH * 0.55));
      whiteboard(g, Math.round(W * 0.58), Math.round(wallH * 0.16), Math.round(W * 0.34), Math.round(wallH * 0.40));
      clock(g, Math.round(W * 0.54), Math.round(wallH * 0.10), 4);
      poster(g, Math.round(W * 0.58), Math.round(wallH * 0.66), Math.round(W * 0.14), Math.round(wallH * 0.24), { bg: '#46508c' });
    }

    floorPlanks(g, W, H, wallH);
    glow(g, W * (wide ? 0.34 : 0.30), wallH + (H - wallH) * 0.22, W * 0.30, 'rgba(150,205,255,0.10)', 1);
    rug(g, W / 2, wallH + (H - wallH) * 0.56, Math.round(W * 0.72), Math.round((H - wallH) * 0.74));

    // ── 책상 배치 (앞줄로 갈수록 크게)
    var rows = wide
      ? [
        { y: 0.13, items: [{ x: 0.50, id: 'host', m: -1 }] },
        { y: 0.40, items: [{ x: 0.17, id: 'banjjak', m: 1 }, { x: 0.83, id: 'que', m: -1 }] },
        { y: 0.70, items: [{ x: 0.35, id: 'chukchuk', m: 1 }, { x: 0.65, id: 'itring', m: -1 }] }
      ]
      : [
        { y: 0.11, items: [{ x: 0.50, id: 'host', m: -1 }] },
        { y: 0.42, items: [{ x: 0.27, id: 'banjjak', m: 1 }, { x: 0.73, id: 'que', m: -1 }] },
        { y: 0.74, items: [{ x: 0.27, id: 'chukchuk', m: 1 }, { x: 0.73, id: 'itring', m: -1 }] }
      ];

    var anchors = {};
    // 뒤에서 앞으로 그리기
    rows.forEach(function (row, ri) {
      var big = ri === 0;
      var dw = Math.round(W * (wide ? (big ? 0.24 : 0.23) : (big ? 0.52 : 0.41)));
      var depth = Math.round(dw * 0.19), face = Math.round(depth * 0.6), legs = big ? 5 : 4;
      var topY = Math.round(wallH + (H - wallH) * row.y);
      row.items.forEach(function (it) {
        var x = Math.round(W * it.x);
        // 책상
        var d = desk(g, x, topY, dw, depth, { face: face, legs: legs, flare: Math.round(dw * 0.08), drawer: big });
        // 의자 + 캐릭터
        chairBack(g, x, topY + 6, it.id === 'que' || it.id === 'host' ? '#4a4280' : '#3d3670');
        char2(g, it.id, x, topY + 7, t, { talking: opt.speaker === it.id }, cs);
        anchors[it.id] = { x: x, y: topY + 7 - BODYH[it.id] * cs, feet: topY + 7 };
        // 모니터 (캐릭터 옆·앞)
        var mw = Math.round(dw * 0.30), mh = Math.round(dw * 0.22);
        monitor(g, x + it.m * Math.round(dw * 0.30), topY - mh + 2, mw, mh, true, t + ri * 300 + x);
        // 책상 위 소품
        var sy = d.top + Math.round(depth * 0.55);
        if (big) {
          laptop(g, x + Math.round(dw * 0.10), sy - 6, true);
          mug(g, x - Math.round(dw * 0.26), sy - 4, '#ffd166');
          papers(g, x - Math.round(dw * 0.38), sy - 3, 30 + ri);
        } else {
          mug(g, x - it.m * Math.round(dw * 0.34), sy - 4, it.id === 'chukchuk' ? '#efe6d4' : '#cfe9ff');
          papers(g, x + it.m * Math.round(dw * 0.30), sy - 3, 40 + ri * 3);
        }
        // 책상 위 조명 번짐
        glow(g, x, sy - 2, dw * 0.46, 'rgba(255,214,150,0.10)', 1);
      });
    });

    // ── 소품
    plantBig(g, Math.round(W * 0.035), H - 2, wide ? 1.7 : 1.1);
    plantBig(g, Math.round(W * 0.965), H - 4, wide ? 1.8 : 1.15);
    if (wide) {
      plantSmall(g, Math.round(W * 0.24), H - 3, 1.7);
      plantSmall(g, Math.round(W * 0.76), H - 5, 1.6);
      plantSmall(g, Math.round(W * 0.09), H - 6, 1.5);
      cart(g, Math.round(W * 0.06), wallH + (H - wallH) * 0.30, 1.2);
      cart(g, Math.round(W * 0.94), wallH + (H - wallH) * 0.62, 1.3);
    } else {
      plantSmall(g, Math.round(W * 0.10), H - 4, 1.3);
      plantSmall(g, Math.round(W * 0.90), H - 6, 1.2);
      cart(g, Math.round(W * 0.88), wallH + (H - wallH) * 0.30, 0.9);
    }
    // 바닥에 흘린 종이·컵
    papers(g, Math.round(W * 0.52), H - 8, 77);

    vignette(g, W, H);
    return anchors;
  }

  function vignette(g, W, H) {
    var grd = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.25, W / 2, H * 0.5, Math.max(W, H) * 0.78);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(10,6,22,0.42)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
  }

  /* ───────────── 공개 API ───────────── */
  var SCENES = { meeting: sceneMeeting, booth: sceneBooth, office: sceneOffice };

  function draw(canvas, kind, opts) {
    opts = opts || {};
    var W = opts.W || 260, H = opts.H || 127;
    canvas.width = W; canvas.height = H;
    var g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    var fn = SCENES[kind] || sceneMeeting;
    var out = fn(g, W, H, opts) || {};
    out.W = W; out.H = H;
    return out;
  }

  global.PX = {
    draw: draw,
    C: C,
    sizes: { BODYW: BODYW, BODYH: BODYH },
    util: { R: R, glow: glow, mulberry32: mulberry32 }
  };
})(window);
