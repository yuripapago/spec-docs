/* 분당 정자 500m — 실측 화이트박스 모형 (Step 1)
   · 건물·도로·수면 외곽선: data.js (OpenStreetMap 실측, ODbL)
   · 조명: 단일 스튜디오 조명(Directional + Hemisphere)만. 날씨·계절·시간대 없음.
   · 지형: 수면 0 → 둔치 2.0 → 대지 5.6 m 의 실제 단차를 거리장으로 만든 높이 지형. */
(function () {
  'use strict';

  var T = window.THREE;
  var D = window.DIORAMA;
  if (!T || !D) {
    document.body.insertAdjacentHTML('beforeend',
      '<p style="position:fixed;inset:40% 0 auto;text-align:center;color:#6f6a61">' +
      'three.js 또는 실측 데이터(data.js)를 불러오지 못했습니다.</p>');
    return;
  }

  // 색을 sRGB로 해석해 리니어로 변환 — 매트한 모형 톤이 날아가지 않도록(three r147)
  if (T.ColorManagement) T.ColorManagement.legacyMode = false;

  /* ── 상수 ─────────────────────────────────────────── */
  var HALF = D.meta.plate[0] / 2;      // 250
  var FLOOD = D.meta.floodLevel;        // 2.0  둔치
  var GROUND = D.meta.groundLevel;      // 5.6  대지·도로
  var WATER = D.meta.waterLevel;        // 0    수면
  var BED = -1.6;                       // 하상(수면 아래, 단면으로만 보임)

  var COL = {
    ground: 0xb2aea4,
    earth: 0xa8a294,
    flood: 0x9fae97,
    sand: 0xa9a292,
    bed: 0x8d9a91,
    water: 0x7b95a6,
    road: 0x9c968c,
    roadMain: 0x8f8a80,
    path: 0xaba69b,
    bridge: 0xa89d8a,
    rail: 0x9d968a,
    plinth: 0xaeaa9f,
    skirt: 0x9a948a,
    edge: 0xa39d91,
    roof: 0xc9c4ba
  };

  /* ── 렌더러 · 장면 ─────────────────────────────────── */
  var canvas = document.getElementById('scene');

  /* WebGL 컨텍스트 폴백 — 같은 canvas에 getContext('webgl2') 후 'webgl'을 재요청하면 null이 될 수 있어
     실패 시 canvas를 교체하며 시도한다. 2D 폴백은 없다. */
  function createRenderer() {
    var attempts = [
      { kind: 'direct', antialias: true },
      { kind: 'webgl2', antialias: true },
      { kind: 'webgl', antialias: true },
      { kind: 'webgl', antialias: false }
    ];
    var lastErr = null;
    for (var i = 0; i < attempts.length; i++) {
      var a = attempts[i];
      if (i > 0) {
        var fresh = document.createElement('canvas');
        fresh.id = 'scene';
        canvas.parentNode.replaceChild(fresh, canvas);
        canvas = fresh;
      }
      try {
        if (a.kind === 'direct') {
          return new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, failIfMajorPerformanceCaveat: false });
        }
        var gl = canvas.getContext(a.kind, {
          antialias: a.antialias,
          alpha: false,
          depth: true,
          stencil: false,
          failIfMajorPerformanceCaveat: false,
          preserveDrawingBuffer: false,
          powerPreference: 'default'
        });
        if (!gl) {
          lastErr = new Error(a.kind + ' 컨텍스트 null');
          continue;
        }
        return new T.WebGLRenderer({ canvas: canvas, context: gl, antialias: a.antialias, alpha: false });
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('WebGL 컨텍스트를 만들지 못했습니다.');
  }

  var renderer;
  try {
    renderer = createRenderer();
  } catch (e) {
    document.body.insertAdjacentHTML('beforeend',
      '<div style="position:fixed;inset:38% 0 auto;text-align:center;color:#6f6a61;padding:0 24px">' +
      '<p style="margin:0 0 6px;font-size:0.95rem">이 브라우저에서 WebGL을 사용할 수 없습니다.</p>' +
      '<p style="margin:0;font-size:0.68rem;color:#97918a;line-height:1.5">' +
      (e && e.message ? String(e.message).replace(/</g, '&lt;') : '알 수 없는 오류') + '</p></div>');
    return;
  }

  // 컨텍스트 손실(모바일 백그라운드 전환 등) 뒤에는 다시 만들 수 없으므로 안내만 남긴다
  canvas.addEventListener('webglcontextlost', function (ev) {
    ev.preventDefault();
    document.body.insertAdjacentHTML('beforeend',
      '<div style="position:fixed;inset:38% 0 auto;text-align:center;color:#6f6a61;padding:0 24px">' +
      '<p style="margin:0;font-size:0.95rem">그래픽 컨텍스트가 끊겼습니다. 화면을 새로 고쳐 주세요.</p></div>');
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.LinearToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  var scene = new T.Scene();
  scene.background = studioBackground();
  scene.fog = new T.Fog(0xefece6, 1600, 3600);

  function studioBackground() {
    var c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.00, '#eeedea');
    grad.addColorStop(0.55, '#e2dfd9');
    grad.addColorStop(1.00, '#d3cfc6');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    return tex;
  }

  var camera = new T.PerspectiveCamera(33, window.innerWidth / window.innerHeight, 1, 5000);

  var controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.85;
  controls.panSpeed = 0.7;
  controls.minDistance = 55;
  controls.maxDistance = 2200;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.screenSpacePanning = false;

  /* ── 조명 ─────────────────────────────────────────── */
  scene.add(new T.HemisphereLight(0xfbfaf6, 0x8f8b82, 0.3));

  var sun = new T.DirectionalLight(0xfffdf8, 1.22);
  sun.position.set(390, 690, -250);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -430;
  sun.shadow.camera.right = 430;
  sun.shadow.camera.top = 430;
  sun.shadow.camera.bottom = -430;
  sun.shadow.camera.near = 120;
  sun.shadow.camera.far = 1900;
  sun.shadow.camera.updateProjectionMatrix();   // 프러스텀 변경을 반영(필수)
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.8;
  scene.add(sun);
  scene.add(sun.target);

  var fill = new T.DirectionalLight(0xeef3ff, 0.06);
  fill.position.set(-360, 230, -420);
  scene.add(fill);

  /* ── 지형 높이 함수 ────────────────────────────────── */
  var water = D.water;                       // [[x,z], ...] 닫힌 링
  var segs = [];
  for (var i = 0; i < water.length; i++) {
    var a = water[i], b = water[(i + 1) % water.length];
    segs.push([a[0], a[1], b[0], b[1]]);
  }

  function insideWater(x, z) {
    var hit = false;                          // 광선 교차(ray casting)
    for (var i = 0, j = water.length - 1; i < water.length; j = i++) {
      var xi = water[i][0], zi = water[i][1], xj = water[j][0], zj = water[j][1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  }

  function distToWater(x, z) {
    var best = 1e9;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var vx = s[2] - s[0], vz = s[3] - s[1];
      var wx = x - s[0], wz = z - s[1];
      var len2 = vx * vx + vz * vz;
      var t = len2 > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / len2)) : 0;
      var dx = wx - vx * t, dz = wz - vz * t;
      var d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function heightAt(x, z, d) {
    if (d === undefined) d = distToWater(x, z);
    if (insideWater(x, z)) return BED + 0.35 * smooth(Math.min(1, d / 9));
    if (d < 1.4) return WATER + 0.06 * (d / 1.4);              // 물가
    if (d < 9) return WATER + 0.06 + (FLOOD - 0.06) * smooth((d - 1.4) / 7.6);
    if (d < 24) return FLOOD;                                   // 둔치
    if (d < 33) return FLOOD + (GROUND - FLOOD) * smooth((d - 24) / 9);  // 제방 사면
    return GROUND;
  }

  /* ── 지형 메쉬 ─────────────────────────────────────── */
  var N = 161, step = (HALF * 2) / (N - 1);
  var pos = [], col = [], idx = [];
  var cG = new T.Color(COL.ground), cE = new T.Color(COL.earth),
      cF = new T.Color(COL.flood), cS = new T.Color(COL.sand), cB = new T.Color(COL.bed);
  var tmp = new T.Color();

  // 높이·거리장을 먼저 계산하고 한 번 평활화(모형 표면이 물결치지 않도록)
  var hArr = new Float32Array(N * N), dArr = new Float32Array(N * N), inArr = new Uint8Array(N * N);
  for (var iz0 = 0; iz0 < N; iz0++) {
    for (var ix0 = 0; ix0 < N; ix0++) {
      var xx = -HALF + ix0 * step, zz = -HALF + iz0 * step;
      var dd = distToWater(xx, zz);
      var ii = iz0 * N + ix0;
      dArr[ii] = dd;
      inArr[ii] = insideWater(xx, zz) ? 1 : 0;
      hArr[ii] = heightAt(xx, zz, dd);
    }
  }
  for (var pass = 0; pass < 2; pass++) {
    var next = new Float32Array(hArr);
    for (var iz1 = 1; iz1 < N - 1; iz1++) {
      for (var ix1 = 1; ix1 < N - 1; ix1++) {
        var i1 = iz1 * N + ix1;
        next[i1] = (hArr[i1] * 4 + hArr[i1 - 1] + hArr[i1 + 1] + hArr[i1 - N] + hArr[i1 + N]) / 8;
      }
    }
    hArr = next;
  }

  for (var iz = 0; iz < N; iz++) {
    for (var ix = 0; ix < N; ix++) {
      var x = -HALF + ix * step, z = -HALF + iz * step;
      var k = iz * N + ix;
      var d = dArr[k], ins = inArr[k], h = hArr[k];
      pos.push(x, h, z);

      if (ins) tmp.copy(cB);
      else if (d < 2.5) tmp.copy(cS);
      else if (d < 24) tmp.copy(cF);
      else if (d < 33) tmp.copy(cS).lerp(cE, 0.6);
      else tmp.copy(cG);
      // 아주 미세한 톤 변화 — 매트한 모형 표면
      var n = (Math.sin(x * 0.045 + z * 0.03) + Math.sin(z * 0.061 - x * 0.02)) * 0.008;
      col.push(Math.min(1, tmp.r + n), Math.min(1, tmp.g + n), Math.min(1, tmp.b + n));
    }
  }
  for (var z1 = 0; z1 < N - 1; z1++) {
    for (var x1 = 0; x1 < N - 1; x1++) {
      var i0 = z1 * N + x1, i1 = i0 + 1, i2 = i0 + N, i3 = i2 + 1;
      idx.push(i0, i2, i1, i1, i2, i3);
    }
  }
  var gTerrain = new T.BufferGeometry();
  gTerrain.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  gTerrain.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  gTerrain.setIndex(idx);
  gTerrain.computeVertexNormals();

  var terrain = new T.Mesh(gTerrain, new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.96, metalness: 0.0
  }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  /* ── 판 옆면(단면) + 받침 ──────────────────────────── */
  (function skirtAndBase() {
    var skirt = [], sIdx = [];
    var per = [];
    for (var ix = 0; ix <= N - 1; ix++) per.push([-HALF + ix * step, -HALF]);
    for (var iz = 1; iz <= N - 1; iz++) per.push([HALF, -HALF + iz * step]);
    for (var ix2 = N - 2; ix2 >= 0; ix2--) per.push([-HALF + ix2 * step, HALF]);
    for (var iz2 = N - 2; iz2 >= 0; iz2--) per.push([-HALF, -HALF + iz2 * step]);
    var bottom = -7.0;
    for (var i = 0; i < per.length; i++) {
      var p = per[i];
      skirt.push(p[0], heightAt(p[0], p[1]), p[1], p[0], bottom, p[1]);
    }
    for (var k = 0; k < per.length - 1; k++) {
      var b0 = k * 2, b1 = b0 + 1, b2 = b0 + 2, b3 = b0 + 3;
      sIdx.push(b0, b1, b2, b2, b1, b3);
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(skirt, 3));
    g.setIndex(sIdx);
    g.computeVertexNormals();
    var m = new T.Mesh(g, new T.MeshStandardMaterial({
      color: COL.skirt, roughness: 0.97, side: T.DoubleSide
    }));
    m.receiveShadow = true;
    scene.add(m);

    var p1 = new T.Mesh(new T.BoxGeometry(514, 5.2, 514),
      new T.MeshStandardMaterial({ color: COL.plinth, roughness: 0.95 }));
    p1.position.y = -9.6;
    p1.receiveShadow = true;
    scene.add(p1);

    var p2 = new T.Mesh(new T.BoxGeometry(528, 2.6, 528),
      new T.MeshStandardMaterial({ color: 0xd7d1c7, roughness: 0.95 }));
    p2.position.y = -13.4;
    scene.add(p2);
  })();

  /* ── 수면 ─────────────────────────────────────────── */
  (function waterSurface() {
    var shape = new T.Shape();
    shape.moveTo(water[0][0], -water[0][1]);
    for (var i = 1; i < water.length; i++) shape.lineTo(water[i][0], -water[i][1]);
    shape.closePath();
    var g = new T.ShapeGeometry(shape, 12);
    var mesh = new T.Mesh(g, new T.MeshStandardMaterial({
      color: COL.water, roughness: 0.28, metalness: 0.06
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = WATER + 0.02;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // 물가선 — 모형에서 수면 경계를 읽기 쉽게
    var lp = [];
    for (var j = 0; j < water.length; j++) lp.push(new T.Vector3(water[j][0], WATER + 0.09, water[j][1]));
    var line = new T.LineLoop(new T.BufferGeometry().setFromPoints(lp),
      new T.LineBasicMaterial({ color: 0x7c94a1, transparent: true, opacity: 0.5 }));
    scene.add(line);
  })();

  /* ── 도로 · 보행로 (지형 높이를 따라) ──────────────── */
  function flatPolygon(pts, y0, color, opts) {
    var shape = new T.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (var i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();
    var g = new T.ShapeGeometry(shape);
    var pa = g.attributes.position;
    for (var v = 0; v < pa.count; v++) {
      var vx = pa.getX(v), vy = pa.getY(v);
      var wz = -vy;
      var hh = heightAt(vx, wz) + (opts && opts.lift !== undefined ? opts.lift : 0.07);
      // 로컬 (x, y, z) → 회전(-90°, X) 후 월드 (x, z, -y): 높이는 로컬 z에 넣는다
      pa.setZ(v, hh);
    }
    g.computeVertexNormals();
    var m = new T.Mesh(g, new T.MeshStandardMaterial({
      color: color, roughness: 0.94, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    return m;
  }

  D.paths.forEach(function (p) {
    scene.add(flatPolygon(p.p, 0, COL.path, { lift: 0.05 }));
  });
  D.roads.forEach(function (r) {
    scene.add(flatPolygon(r.p, 0, r.k === 'main' || r.k === 'hwy' ? COL.roadMain : COL.road, { lift: 0.08 }));
  });

  /* ── 교량 ─────────────────────────────────────────── */
  function ribbonSides(pts, w) {
    var left = [], right = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], d;
      if (i === 0) d = [pts[1][0] - p[0], pts[1][1] - p[1]];
      else if (i === pts.length - 1) d = [p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]];
      else {
        var d1 = [p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]];
        var d2 = [pts[i + 1][0] - p[0], pts[i + 1][1] - p[1]];
        var l1 = Math.hypot(d1[0], d1[1]) || 1, l2 = Math.hypot(d2[0], d2[1]) || 1;
        d = [d1[0] / l1 + d2[0] / l2, d1[1] / l1 + d2[1] / l2];
      }
      var l = Math.hypot(d[0], d[1]) || 1;
      var nx = -d[1] / l * w / 2, nz = d[0] / l * w / 2;
      left.push([p[0] + nx, p[1] + nz]);
      right.push([p[0] - nx, p[1] - nz]);
    }
    return { left: left, right: right };
  }

  function extrudeOutline(pts, top, depth, color, matOpts) {
    var shape = new T.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (var i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();
    var g = new T.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false, steps: 1 });
    var m = new T.Mesh(g, new T.MeshStandardMaterial(Object.assign({
      color: color, roughness: 0.92, metalness: 0.0
    }, matOpts || {})));
    m.rotation.x = -Math.PI / 2;
    m.position.y = top - depth;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  D.bridges.forEach(function (b) {
    var pts = b.c;
    if (pts.length < 2) return;
    var main = b.k !== 'path';
    var deckTop = main ? GROUND + 0.42 : GROUND + 0.72;
    var depth = main ? 1.5 : 0.5;
    var sides = ribbonSides(pts, b.w);
    var outline = sides.left.concat(sides.right.slice().reverse());
    scene.add(extrudeOutline(outline, deckTop, depth, COL.bridge));

    // 난간
    [sides.left, sides.right].forEach(function (edge) {
      if (edge.length < 2) return;
      var rail = ribbonSides(edge, 0.42);
      var ro = rail.left.concat(rail.right.slice().reverse());
      scene.add(extrudeOutline(ro, deckTop + (main ? 1.15 : 0.95), main ? 0.22 : 0.18, COL.rail));
    });
  });

  // 주 교량 교각 (수면 안쪽에 2개)
  (function piers() {
    var b = D.bridges.filter(function (x) { return x.k !== 'path'; })
      .sort(function (p, q) { return q.w - p.w; })[0];
    if (!b) return;
    var pts = b.c;
    var marks = [];
    for (var i = 1; i < pts.length; i++) {
      var insA = insideWater(pts[i - 1][0], pts[i - 1][1]);
      var insB = insideWater(pts[i][0], pts[i][1]);
      if (insA !== insB) marks.push(pts[i]);
    }
    if (marks.length < 2) return;
    var mid = [(marks[0][0] + marks[1][0]) / 2, (marks[0][1] + marks[1][1]) / 2];
    [0.3, 0.7].forEach(function (t) {
      var px = marks[0][0] + (marks[1][0] - marks[0][0]) * t;
      var pz = marks[0][1] + (marks[1][1] - marks[0][1]) * t;
      var h = GROUND - 1.5 - BED;
      var pier = new T.Mesh(new T.BoxGeometry(3.2, h, b.w * 0.62),
        new T.MeshStandardMaterial({ color: 0xcdc6b9, roughness: 0.95 }));
      pier.position.set(px, BED + h / 2, pz);
      pier.castShadow = true;
      pier.receiveShadow = true;
      scene.add(pier);
    });
    void mid;
  })();

  /* ── 건물 ─────────────────────────────────────────── */
  var PALETTE = {
    office: [0xf7f6f2, 0xf1efe9],
    commercial: [0xefece4, 0xeae6dd],
    apartments: [0xecebe4, 0xe6e4dc, 0xf2f0eb],
    school: [0xefece4],
    civic: [0xf2efe8],
    yes: [0xe9e5dd, 0xefebe3]
  };
  var edgeMat = new T.LineBasicMaterial({
    color: COL.edge, transparent: true, opacity: 0.5
  });
  var roofMats = {};
  function roofMat(c) {
    if (!roofMats[c]) roofMats[c] = new T.MeshStandardMaterial({ color: c, roughness: 0.9 });
    return roofMats[c];
  }

  D.buildings.forEach(function (b, n) {
    var pts = b.p;
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
      pts = pts.slice(0, -1);
    }
    if (pts.length < 3) return;
    var shape = new T.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (var i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();

    var g = new T.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false, steps: 1 });
    g.computeVertexNormals();

    var pal = PALETTE[b.k] || PALETTE.yes;
    var base = new T.Color(pal[n % pal.length]);
    base.offsetHSL(0, 0, ((n * 37) % 7 - 3) * 0.004);
    var wall = new T.MeshStandardMaterial({ color: base, roughness: 0.93, metalness: 0.0 });
    var roof = roofMat(COL.roof);

    var mesh = new T.Mesh(g, [roof, wall]);   // 0: 상·하 캡, 1: 옆면
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = GROUND;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    var eg = new T.EdgesGeometry(g, 24);
    var lines = new T.LineSegments(eg, edgeMat);
    lines.rotation.x = -Math.PI / 2;
    lines.position.y = GROUND;
    scene.add(lines);
  });

  /* ── 라벨 ─────────────────────────────────────────── */
  function labelSprite(title, sub, scale) {
    var W = 512, H = sub ? 170 : 120;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 58px -apple-system, "Pretendard", "Noto Sans KR", sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.shadowColor = 'rgba(255,255,255,0.95)';
    g.shadowBlur = 16;
    g.fillText(title, W / 2, sub ? 60 : 60);
    g.shadowBlur = 0;
    g.fillStyle = '#3f3c36';
    g.fillText(title, W / 2, sub ? 60 : 60);
    if (sub) {
      g.font = '400 42px -apple-system, "Pretendard", "Noto Sans KR", sans-serif';
      g.fillStyle = '#6f6a61';
      g.fillText(sub, W / 2, 124);
    }
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.minFilter = T.LinearFilter;
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    var sp = new T.Sprite(mat);
    var s = scale || 1;
    sp.scale.set(78 * s, 78 * s * (H / W), 1);
    return sp;
  }

  var leaderMat = new T.LineBasicMaterial({ color: 0x8d887d, transparent: true, opacity: 0.55 });
  D.labels.forEach(function (L) {
    var sp = labelSprite(L.t, L.s, 0.8);
    sp.position.set(L.x, L.y + 6, L.z);
    scene.add(sp);
    if (L.y0 !== undefined) {
      var lg = new T.BufferGeometry().setFromPoints([
        new T.Vector3(L.x, L.y0 + 0.5, L.z),
        new T.Vector3(L.x, L.y + 1.5, L.z)
      ]);
      scene.add(new T.Line(lg, leaderMat));
    }
  });

  /* ── Step 2: 실측 도로·보행로 위의 차량·보행자 ───────── */
  var traffic = null;
  if (window.DIORAMA_TRAFFIC) {
    traffic = window.DIORAMA_TRAFFIC.create({
      T: T, scene: scene, lines: D.lines || [], bridges: D.bridges || [],
      ground: GROUND, heightAt: heightAt, seed: 20261215
    });
  }

  /* ── 시점 프리셋 ───────────────────────────────────── */
  var VIEWS = [
    { pos: [656, 698, 719], tar: [0, 0, 0] },         // 전경
    { pos: [156, 499, 71], tar: [-155, 60, 10] },     // 그린팩토리 · 1784
    { pos: [-6, 15, -60], tar: [-78, 5, -68] },       // 출근길 · 불정로 그린팩토리 앞
    { pos: [222, 20, 25], tar: [196, 3, -20] },       // 탄천 산책로
    { pos: [0, 1150, 24], tar: [0, 0, 0], top: true }  // 탑뷰
  ];
  var tween = null;

  function portraitScale() {
    var aspect = window.innerWidth / window.innerHeight;
    if (aspect >= 1.05) return 1;
    return Math.min(2.3, 1.05 / aspect);
  }

  function setView(i, instant) {
    var v = VIEWS[i];
    if (!v) return;
    var toTar = new T.Vector3(v.tar[0], v.tar[1], v.tar[2]);
    var toPos = new T.Vector3(v.pos[0], v.pos[1], v.pos[2]);
    var ps = portraitScale();
    if (ps > 1 && !v.top) {
      toPos.sub(toTar).multiplyScalar(ps).add(toTar);
    }
    if (instant) {
      camera.position.copy(toPos);
      controls.target.copy(toTar);
      controls.update();
      tween = null;
      return;
    }
    tween = {
      t: 0, dur: 1150,
      fromPos: camera.position.clone(), toPos: toPos,
      fromTar: controls.target.clone(), toTar: toTar
    };
  }

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  var viewButtons = Array.prototype.slice.call(document.querySelectorAll('.views button'));
  viewButtons.forEach(function (btn, i) {
    btn.addEventListener('click', function () {
      viewButtons.forEach(function (b) { b.classList.remove('on'); });
      btn.classList.add('on');
      setView(i);
    });
  });

  /* ── 실측 요약 값 ─────────────────────────────────── */
  (function facts() {
    var s = D.stats;
    document.getElementById('f-gf').textContent =
      s.gf.h + ' m · ' + s.gf.lv + 'F / 매스 ' + s.gf.w + ' × ' + s.gf.d + ' m';
    document.getElementById('f-1784').textContent =
      s.n1784.h + ' m · ' + s.n1784.lv + 'F / 매스 ' + s.n1784.w + ' × ' + s.n1784.d + ' m';
    document.getElementById('f-bridge').textContent =
      s.bridge.len + ' m · 폭 ' + s.bridge.w + ' m';
    document.getElementById('f-water').textContent = s.waterWidth + ' m (판 중심 단면)';
    var ft = document.getElementById('f-traffic');
    if (ft && traffic) {
      var t = traffic.stats;
      ft.textContent = '차량 ' + t.vehicles + ' · 보행자 ' + t.peds +
        ' (자전거 ' + t.cyclists + ')';
    }
  })();

  var facts = document.getElementById('facts');
  if (window.innerWidth < 860) {
    facts.classList.add('collapsed');
    document.getElementById('factsToggle').setAttribute('aria-expanded', 'false');
  }
  document.getElementById('factsToggle').addEventListener('click', function () {
    var collapsed = facts.classList.toggle('collapsed');
    this.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });

  /* ── 축척 막대 ─────────────────────────────────────── */
  var barLine = document.getElementById('barLine');
  var barLabel = document.getElementById('barLabel');
  var NICE = [5, 10, 20, 25, 50, 100, 200, 250];

  function updateScaleBar() {
    if (!barLine) return;
    var dist = camera.position.distanceTo(controls.target);
    var hpx = window.innerHeight;
    var mPerPx = (2 * dist * Math.tan(camera.fov * Math.PI / 360)) / hpx;
    var pick = NICE[0], px = 0;
    for (var i = 0; i < NICE.length; i++) {
      var w = NICE[i] / mPerPx;
      if (w <= 190) { pick = NICE[i]; px = w; }
    }
    barLine.style.width = Math.round(px) + 'px';
    barLine.style.height = '100%';
    barLine.style.background = 'rgba(70,64,54,0.55)';
    barLine.parentNode.style.width = Math.round(px) + 'px';
    barLabel.textContent = pick + ' m';
  }

  /* ── 루프 ─────────────────────────────────────────── */
  var clock = new T.Clock();
  var lastBar = 0;

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }
  window.addEventListener('resize', onResize);

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(0.06, clock.getDelta());

    if (traffic) traffic.update(dt);

    if (tween) {
      tween.t += dt * 1000;
      var k = Math.min(1, tween.t / tween.dur);
      var e = ease(k);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTar, tween.toTar, e);
      if (k >= 1) tween = null;
    }

    controls.update();
    renderer.render(scene, camera);

    lastBar += dt;
    if (lastBar > 0.12) { lastBar = 0; updateScaleBar(); }
  }

  // 초기 화면: 전경 프리셋
  setView(0, true);
  updateScaleBar();
  animate();

  /* ── 움직임 재생/일시정지 ──────────────────────────── */
  var motionBtn = document.getElementById('motionToggle');
  var playing = true;

  function paintMotion() {
    if (!motionBtn) return;
    motionBtn.textContent = playing ? '❚❚' : '▶';
    motionBtn.setAttribute('aria-pressed', playing ? 'false' : 'true');
    motionBtn.setAttribute('aria-label', playing ? '움직임 일시정지' : '움직임 재생');
    motionBtn.classList.toggle('paused', !playing);
  }

  if (motionBtn) {
    motionBtn.addEventListener('click', function () {
      playing = !playing;
      if (traffic) traffic.setPlaying(playing);
      paintMotion();
    });
    paintMotion();
  }

  // 바깥에서 확인할 수 있게 상태 노출
  window.__diorama = {
    camera: camera, controls: controls, scene: scene, renderer: renderer,
    setView: setView, traffic: traffic
  };
})();
