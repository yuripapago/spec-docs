/* 분당 정자 500m — Step 3: 실물 대조 매스 + 절차적 스킨
   · 건물·도로·수면 외곽선: data.js (OpenStreetMap 실측, ODbL)
   · 매스: 그린팩토리(포디움 + 28F 타워), 1784(매스 3개 + 아트리움 2개), 불정교 교각 보강
   · 재질: materials.js (CanvasTexture 절차 생성) — 파사드·도로·보도·수면·잔디
   · 조명: 단일 스튜디오 조명 + 아주 약한 환경광(IBL). 날씨·계절·시간대 없음.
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
    ground: 0xafaba1,
    earth: 0xa49e90,
    flood: 0x93a07e,
    sand: 0xa79f8c,
    bed: 0x7d8a80,
    water: 0x7c95a0,
    path: 0xb0aba0,
    bike: 0xa9705a,
    bridge: 0xb2ada2,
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
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  var scene = new T.Scene();
  scene.background = studioBackground();
  scene.fog = new T.Fog(0xefece6, 1700, 3800);

  /* ── 절차적 재질(파사드·도로·수면) ─────────────────── */
  if (!window.DIORAMA_MAT) {
    document.body.insertAdjacentHTML('beforeend',
      '<p style="position:fixed;inset:40% 0 auto;text-align:center;color:#6f6a61">' +
      '재질 모듈(materials.js)을 불러오지 못했습니다.</p>');
    return;
  }
  var MAT = window.DIORAMA_MAT.create(renderer, scene);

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
  scene.add(new T.HemisphereLight(0xfbfaf6, 0x8f8b82, 0.24));

  var sun = new T.DirectionalLight(0xfffdf8, 1.24);
  sun.position.set(390, 690, -250);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -430;
  sun.shadow.camera.right = 430;
  sun.shadow.camera.top = 430;
  sun.shadow.camera.bottom = -430;
  sun.shadow.camera.near = 120;
  sun.shadow.camera.far = 1900;
  sun.shadow.camera.updateProjectionMatrix();   // 프러스텀 변경을 반영(필수)
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.9;
  sun.shadow.radius = 3;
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
  var pos = [], col = [], idx = [], uvs = [];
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
      uvs.push(x, z);

      if (ins) tmp.copy(cB);
      else if (d < 2.5) tmp.copy(cS);
      else if (d < 24) tmp.copy(cF);
      else if (d < 33) tmp.copy(cF).lerp(cG, 0.62);   // 제방 사면 — 잔디에서 대지로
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
  gTerrain.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  gTerrain.setIndex(idx);
  gTerrain.computeVertexNormals();

  var terrain = new T.Mesh(gTerrain, new T.MeshStandardMaterial({
    vertexColors: true, map: MAT.grain, roughness: 0.96, metalness: 0.0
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
    var mesh = new T.Mesh(g, MAT.water);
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

  /* ── 도로 · 보행로 · 녹지 (지형 높이를 따라) ────────── */
  function flatPolygon(pts, material, opts) {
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
    var m = new T.Mesh(g, material);
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    return m;
  }

  /* 둔치·공원 녹지 — 실측 landuse 폴리곤에 잔디 재질 */
  D.greens.forEach(function (gr) {
    if (gr.k === 'grass' || gr.k === 'park') {
      scene.add(flatPolygon(gr.p, MAT.grass, { lift: 0.045 }));
    } else if (gr.k === 'parking') {
      scene.add(flatPolygon(gr.p, MAT.asphalt(0xb9b4aa), { lift: 0.05 }));
    }
  });

  /* 아스팔트 — 간선은 톤을 더 짙게 */
  var roadMainMat = MAT.asphalt(0xd6d1c8);
  var roadMat = MAT.asphalt(0xf2eee6);
  D.roads.forEach(function (r) {
    var main = r.k === 'main' || r.k === 'hwy';
    scene.add(flatPolygon(r.p, main ? roadMainMat : roadMat, { lift: 0.08 }));
  });

  /* 보도·산책로·자전거도로 톤 구분 */
  var bikeMat = new T.MeshStandardMaterial({
    map: MAT.tex.paver, color: 0xb07a5f, roughness: 0.94, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
  var walkMat = new T.MeshStandardMaterial({
    map: MAT.tex.paver, color: 0xc7c1b0, roughness: 0.95, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
  var riverWalkMat = new T.MeshStandardMaterial({
    map: MAT.tex.paver, color: 0x93a48c, roughness: 0.95, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
  D.paths.forEach(function (p) {
    var isBike = p.n && p.n.indexOf('자전거') >= 0;
    var wide = (p.w || 3) >= 3.3;
    var riverside = distToWater(p.p[0][0], p.p[0][1]) < 55;
    var mat = isBike ? bikeMat : (wide && riverside ? riverWalkMat : (wide ? walkMat : MAT.paver));
    scene.add(flatPolygon(p.p, mat, { lift: 0.115 }));
  });

  /* ── 횡단보도(실측 footway=crossing 7곳) + 정지선 ──── */
  (function crosswalks() {
    var roadLines = D.lines.filter(function (l) { return l.k !== 'path' && (l.w || 0) >= 5; });
    function onRoad(x, z) {
      for (var i = 0; i < roadLines.length; i++) {
        var c = roadLines[i].c, half = (roadLines[i].w || 6) / 2 - 0.5;
        for (var j = 1; j < c.length; j++) {
          var ax = c[j - 1][0], az = c[j - 1][1];
          var bx = c[j][0], bz = c[j][1];
          var vx = bx - ax, vz = bz - az;
          var len2 = vx * vx + vz * vz || 1;
          var t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / len2));
          var dx = x - (ax + vx * t), dz = z - (az + vz * t);
          if (dx * dx + dz * dz <= half * half) return true;
        }
      }
      return false;
    }

    var verts = [];
    function bar(cx, cz, dirX, dirZ, len, thick) {
      // dir = 보행 방향, 막대는 그 직각(도로 방향)으로 놓는다
      var nx = -dirZ, nz = dirX;
      var y = heightAt(cx, cz) + 0.1;
      var hx = nx * len / 2, hz = nz * len / 2;
      var tx = dirX * thick / 2, tz = dirZ * thick / 2;
      var p0x = cx - hx - tx, p0z = cz - hz - tz;
      var p1x = cx + hx - tx, p1z = cz + hz - tz;
      var p2x = cx + hx + tx, p2z = cz + hz + tz;
      var p3x = cx - hx + tx, p3z = cz - hz + tz;
      verts.push(p0x, y, p0z, p2x, y, p2z, p1x, y, p1z);
      verts.push(p0x, y, p0z, p3x, y, p3z, p2x, y, p2z);
    }

    D.lines.forEach(function (ln) {
      if (!ln.ft || ln.ft.indexOf('crossing') < 0) return;
      var pts = ln.c, cw = Math.min(3.6, ln.w || 3);
      // 폴리라인을 0.35 m 간격으로 샘플
      var acc = 0, samples = [];
      for (var i = 1; i < pts.length; i++) {
        var ax = pts[i - 1][0], az = pts[i - 1][1];
        var bx = pts[i][0], bz = pts[i][1];
        var seg = Math.hypot(bx - ax, bz - az) || 1;
        var t = 0;
        while (t < seg) {
          var f = t / seg;
          samples.push([ax + (bx - ax) * f, az + (bz - az) * f, (bx - ax) / seg, (bz - az) / seg]);
          t += 0.35;
        }
        acc += seg;
      }
      var inside = samples.map(function (s) { return onRoad(s[0], s[1]); });
      // 도로 안 구간별로 막대를 0.9 m 간격으로
      var last = -99, firstIdx = -1, lastIdx = -1;
      for (var k = 0; k < samples.length; k++) {
        if (!inside[k]) { last = -99; continue; }
        if (firstIdx < 0) firstIdx = k;
        if (k - last >= 0.9 / 0.35) {
          var s = samples[k];
          bar(s[0], s[1], s[2], s[3], cw, 0.5);
          last = k;
        }
        lastIdx = k;
      }
      if (firstIdx < 0) return;
      // 정지선 — 횡단 양 끝에서 1.2 m 바깥, 횡단과 직각으로 만나는 도로 폭까지만
      [firstIdx, lastIdx].forEach(function (idx, n) {
        var s = samples[idx];
        var dirX = s[2], dirZ = s[3];
        var nx = -dirZ, nz = dirX;
        var hw = 0, roadDx = 0, roadDz = 0;
        roadLines.forEach(function (l) {
          var c = l.c;
          for (var j = 1; j < c.length; j++) {
            var ax = c[j - 1][0], az = c[j - 1][1], bx = c[j][0], bz = c[j][1];
            var vx = bx - ax, vz = bz - az, len2 = vx * vx + vz * vz || 1;
            var t = Math.max(0, Math.min(1, ((s[0] - ax) * vx + (s[1] - az) * vz) / len2));
            var dx = s[0] - (ax + vx * t), dz = s[1] - (az + vz * t);
            var half = (l.w || 6) / 2;
            if (dx * dx + dz * dz <= half * half && half > hw) {
              hw = half;
              var vl = Math.sqrt(len2);
              roadDx = vx / vl; roadDz = vz / vl;
            }
          }
        });
        if (hw < 4) return;
        // 횡단 방향이 도로와 나란하면(모서리를 따라 지나는 횡단) 정지선을 그리지 않는다
        if (Math.abs(dirX * roadDx + dirZ * roadDz) > 0.45) return;
        /* 정지선 — 횡단 양옆으로 1.2 m, 차로폭을 가로지르는 0.6 m 띠.
           횡단 방향(dir)이 도로를 가로지르므로 띠의 긴 축이 dir, 두께가 도로 진행 방향(n)이다. */
        var sgn = n === 0 ? 1 : -1;              // 횡단 양 끝에서 도로 중심 쪽으로
        var y = heightAt(s[0], s[1]) + 0.105;
        [-1, 1].forEach(function (side) {
          var cx = s[0] + nx * (cw / 2 + 1.2) * side;
          var cz = s[1] + nz * (cw / 2 + 1.2) * side;
          var ex = cx + dirX * hw * sgn, ez = cz + dirZ * hw * sgn;
          var tx = nx * 0.3, tz = nz * 0.3;
          verts.push(cx - tx, y, cz - tz, ex + tx, y, ez + tz, ex - tx, y, ez - tz);
          verts.push(cx - tx, y, cz - tz, cx + tx, y, cz + tz, ex + tx, y, ez + tz);
        });
      });
      void acc;
    });

    if (verts.length) {
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
      g.computeVertexNormals();
      var m = new T.Mesh(g, new T.MeshStandardMaterial({
        color: 0xefebe0, roughness: 0.86, metalness: 0.0, side: T.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
      }));
      m.receiveShadow = true;
      scene.add(m);
      window.__crosswalkVerts = verts.length;
    }
  })();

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

  // 주 교량 교각 — 수면 안쪽 3개 교각(원형 기둥 2개 + 캡빔), 양안 교대, 상판 하부 거더
  (function piers() {
    var b = D.bridges.filter(function (x) { return x.k !== 'path'; })
      .sort(function (p, q) { return q.w - p.w; })[0];
    if (!b) return;
    var pts = b.c;
    /* 교량 중심선과 수면 폴리곤 변의 교점 — 끝점이 모두 물 밖이어도 물 구간을 찾는다 */
    function segCross(p0, p1, q0, q1) {
      var rx = p1[0] - p0[0], rz = p1[1] - p0[1];
      var sx = q1[0] - q0[0], sz = q1[1] - q0[1];
      var den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-9) return null;
      var t = ((q0[0] - p0[0]) * sz - (q0[1] - p0[1]) * sx) / den;
      var u = ((q0[0] - p0[0]) * rz - (q0[1] - p0[1]) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) return null;
      return [p0[0] + rx * t, p0[1] + rz * t];
    }
    var marks = [];
    for (var i = 1; i < pts.length; i++) {
      for (var k = 0; k < water.length; k++) {
        var hit = segCross(pts[i - 1], pts[i], water[k], water[(k + 1) % water.length]);
        if (hit) marks.push(hit);
      }
    }
    if (marks.length < 2) return;
    // 교량 진행 방향으로 정렬해 첫·끝 물가를 쓴다
    var ux0 = pts[pts.length - 1][0] - pts[0][0], uz0 = pts[pts.length - 1][1] - pts[0][1];
    var ul = Math.hypot(ux0, uz0) || 1;
    marks.sort(function (a, bb) {
      return ((a[0] - pts[0][0]) * ux0 + (a[1] - pts[0][1]) * uz0) / ul -
        ((bb[0] - pts[0][0]) * ux0 + (bb[1] - pts[0][1]) * uz0) / ul;
    });
    marks = [marks[0], marks[marks.length - 1]];
    var ax = marks[1][0] - marks[0][0], az = marks[1][1] - marks[0][1];
    var L = Math.hypot(ax, az) || 1;
    var ux = ax / L, uz = az / L;
    var deckBottom = GROUND + 0.42 - 1.5;      // 데크 상단 - 두께
    var conc = new T.MeshStandardMaterial({ color: 0xc6bfb1, roughness: 0.94 });
    var concDark = new T.MeshStandardMaterial({ color: 0xb2ab9d, roughness: 0.95 });

    for (var p = 1; p <= 3; p++) {
      var t = p / 4;
      var cx = marks[0][0] + ax * t, cz = marks[0][1] + az * t;
      // 캡빔(상판 바로 아래 가로보)
      var cap = new T.Mesh(new T.BoxGeometry(L * 0 + 2.6, 1.35, b.w * 0.92), conc);
      cap.position.set(cx, deckBottom - 0.7, cz);
      cap.rotation.y = -Math.atan2(uz, ux);
      cap.castShadow = true; cap.receiveShadow = true;
      scene.add(cap);
      // 원형 교각 2개(폭 방향)
      [-1, 1].forEach(function (s) {
        var off = b.w * 0.26 * s;
        var px = cx - uz * off, pz = cz + ux * off;
        var h = deckBottom - 1.3 - BED;
        var col = new T.Mesh(new T.CylinderGeometry(1.05, 1.15, h, 14), conc);
        col.position.set(px, BED + h / 2, pz);
        col.castShadow = true; col.receiveShadow = true;
        scene.add(col);
        var foot = new T.Mesh(new T.CylinderGeometry(2.0, 2.2, 0.9, 14), concDark);
        foot.position.set(px, BED + 0.45, pz);
        foot.receiveShadow = true;
        scene.add(foot);
      });
    }

    // 교대(양안) — 물밖 지점에 두툼한 벽체
    [marks[0], marks[1]].forEach(function (m, idx) {
      var sgn = idx === 0 ? -1 : 1;
      var cx = m[0] + ux * 2.2 * sgn, cz = m[1] + uz * 2.2 * sgn;
      var h = deckBottom - 0.2 - BED;
      var ab = new T.Mesh(new T.BoxGeometry(4.2, h, b.w * 1.01), concDark);
      ab.position.set(cx, BED + h / 2, cz);
      ab.rotation.y = -Math.atan2(uz, ux);
      ab.castShadow = true; ab.receiveShadow = true;
      scene.add(ab);
    });

    // 상판 하부 거더 3본
    var gLen = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]);
    var midX = (pts[0][0] + pts[pts.length - 1][0]) / 2;
    var midZ = (pts[0][1] + pts[pts.length - 1][1]) / 2;
    [-0.3, 0, 0.3].forEach(function (f) {
      var gd = new T.Mesh(new T.BoxGeometry(gLen, 0.95, 0.7), conc);
      gd.position.set(midX, deckBottom - 0.45, midZ);
      gd.rotation.y = -Math.atan2(uz, ux);
      gd.translateZ(b.w * f);
      gd.castShadow = true;
      scene.add(gd);
    });
  })();

  /* ── 건물 ─────────────────────────────────────────── */
  var edgeMat = new T.LineBasicMaterial({
    color: COL.edge, transparent: true, opacity: 0.22
  });
  var PV_MAT = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.4, metalness: 0.45, envMapIntensity: 0.8
  });

  function cleanRing(pts) {
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
      return pts.slice(0, -1);
    }
    return pts;
  }
  function polyShape(pts) {
    var shape = new T.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (var i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();
    return shape;
  }
  function bboxOf(pts) {
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    pts.forEach(function (p) {
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1];
    });
    return [x0, x1, z0, z1];
  }
  function centroidOf(pts) {
    var x = 0, z = 0;
    pts.forEach(function (p) { x += p[0]; z += p[1]; });
    return [x / pts.length, z / pts.length];
  }
  function scaledPoly(pts, k) {
    var c = centroidOf(pts);
    return pts.map(function (p) { return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]; });
  }
  function flatPoly(pts, y, mat) {
    var m = new T.Mesh(new T.ShapeGeometry(polyShape(pts)), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    return m;
  }
  /* 띠(링) 압출 — 옥상 파라펫·석재 코니스. 속이 빈다 */
  function ringMesh(outerPts, innerPts, y, depth, mat) {
    var shape = polyShape(outerPts);
    var hole = new T.Path();
    hole.moveTo(innerPts[0][0], -innerPts[0][1]);
    for (var i = 1; i < innerPts.length; i++) hole.lineTo(innerPts[i][0], -innerPts[i][1]);
    hole.closePath();
    shape.holes.push(hole);
    var g = new T.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false });
    g.computeVertexNormals();
    var m = new T.Mesh(g, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  /* BoxGeometry 는 면마다 UV가 0..1 이라, 실제 크기(m)로 펼쳐서 재질 타일이 맞게 한다 */
  function boxGeo(w, h, d) {
    var g = new T.BoxGeometry(w, h, d);
    var uv = g.attributes.uv;
    var fw = [d, d, w, w, w, w];
    var fh = [h, h, d, d, h, h];
    for (var f = 0; f < 6; f++) {
      for (var i = 0; i < 4; i++) {
        var idx = f * 4 + i;
        uv.setXY(idx, uv.getX(idx) * fw[f], uv.getY(idx) * fh[f]);
      }
    }
    uv.needsUpdate = true;
    return g;
  }
  function meshBox(w, h, d, x, y, z, mat, shadow) {
    var m = new T.Mesh(boxGeo(w, h, d), mat);
    m.position.set(x, y, z);
    if (shadow !== false) { m.castShadow = true; m.receiveShadow = true; }
    scene.add(m);
    return m;
  }

  /* NAVER 워드마크 — 파사드 상단에 0.35 m 띄워 붙는 평면(가로 w m) */
  function logoPlane(w, x, y, z, ry) {
    var m = new T.Mesh(new T.PlaneGeometry(w, w * 0.25), MAT.logo);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = false;
    m.receiveShadow = false;
    m.renderOrder = 3;
    scene.add(m);
    return m;
  }

  /* 정점 색을 가진 지오메트리 병합기 — 루버·장비를 draw call 1로 */
  function Builder() { this.p = []; this.n = []; this.c = []; }
  Builder.prototype.push = function (geo, matrix, colorHex) {
    var g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    var pa = g.attributes.position.array, na = g.attributes.normal.array;
    var col = new T.Color(colorHex);
    for (var i = 0; i < pa.length; i += 3) {
      this.p.push(pa[i], pa[i + 1], pa[i + 2]);
      this.n.push(na[i], na[i + 1], na[i + 2]);
      this.c.push(col.r, col.g, col.b);
    }
    g.dispose();
  };
  Builder.prototype.mesh = function (mat) {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    var m = new T.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  /* 파사드 재질 — 종류별 따뜻한 크림·베이지·라이트그레이에 미세한 색차 */
  var wallCache = {};
  var WALL_TINTS = {
    apartments: [0xffffff, 0xf8f2e4, 0xf1ebdd, 0xeae3d5],
    commercial: [0xffffff, 0xf5efe1],
    school: [0xf4f0e3],
    civic: [0xf2eee2],
    yes: [0xefeade],
    office: [0xe7eae7]
  };
  function wallMat(kind, n) {
    var tints = WALL_TINTS[kind] || WALL_TINTS.yes;
    var key = kind + (n % tints.length);
    if (!wallCache[key]) wallCache[key] = MAT.apt(tints[n % tints.length]);
    return wallCache[key];
  }

  var gfTower = null, gfPodium = null, n1784 = null;
  D.buildings.forEach(function (b) {
    if (b.n === '네이버 그린팩토리') gfTower = b;
    if (b.n === '네이버 1784') n1784 = b;
  });
  if (gfTower) {
    var gfc = centroidOf(gfTower.p), bestD = 1e9;
    D.buildings.forEach(function (b) {
      if (b === gfTower || b.k !== 'commercial' || b.h > 20) return;
      var c = centroidOf(b.p);
      var d = Math.hypot(c[0] - gfc[0], c[1] - gfc[1]);
      if (d < bestD) { bestD = d; gfPodium = b; }
    });
  }

  /* ── 그린팩토리 — 라임스톤 포디움 + 딥그린 유리 격자 타워 ──────────────
     실물 사진 대조: 초록 수직 루버가 아니라 짙은 에메랄드 반사유리의 사각 패널 격자이고,
     상층부는 하늘을 받아 연두로 뜬다. 최상단에는 흰 NAVER 워드마크.
     예전 0.46 m 루버 형상은 원거리 서브픽셀에서 물결(모아레)을 만들어 걷어냈다. */
  (function greenFactory() {
    if (!gfTower) return;
    var pts = cleanRing(gfTower.p);
    var H = gfTower.h;
    var c = centroidOf(pts);
    var bb = bboxOf(pts);

    // 타워 — 딥그린 유리 격자 3단(아래 짙게 → 위 밝게)
    [[0, 44, MAT.gfGlassTint(0xb9cbaf)], [44, 92, MAT.gfGlassTint(0xe2eedb)], [92, H, MAT.gfGlassBright]].forEach(function (s) {
      var hh = s[1] - s[0];
      var g = new T.ExtrudeGeometry(polyShape(pts), { depth: hh, bevelEnabled: false, steps: 1 });
      g.computeVertexNormals();
      var mesh = new T.Mesh(g, [MAT.roofWhite, s[2]]);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = GROUND + s[0];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    });

    // 유리 상자의 네 귀 — 은빛 모서리 포스트
    pts.forEach(function (p) {
      meshBox(0.5, H, 0.5, p[0], GROUND + H / 2, p[1], MAT.metal(0xd8ddd7, 0.5));
    });

    // 상단 파라펫(링 — 옥상 잔디를 덮지 않는다)
    ringMesh(scaledPoly(pts, 1.004), scaledPoly(pts, 0.975), GROUND + H - 0.35, 1.4, MAT.metal(0xdadfd8, 0.6));

    // 옥상: 잔디 + 헬리패드 + 설비
    var roofY = GROUND + H;
    scene.add(flatPoly(scaledPoly(pts, 0.9), roofY + 0.06, MAT.roofLawn));
    var pad = new T.Mesh(new T.CircleGeometry(7.4, 44), MAT.pad('H'));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(c[0] + 3, roofY + 0.13, c[1] - 2);
    scene.add(pad);
    meshBox(12, 3.4, 9, bb[0] + 14, roofY + 1.7, bb[2] + 12, MAT.metal(0xc4c4bd, 0.7));
    meshBox(5, 2.2, 4, bb[0] + 10, roofY + 1.1, bb[3] - 8, MAT.metal(0xb9bab2, 0.75));

    // 최상단 NAVER 워드마크 — 사진처럼 상단 모서리에 흰 글자
    logoPlane(18, (bb[0] + bb[1]) / 2 + 12, roofY - 6.4, bb[2] - 0.35, Math.PI);
    logoPlane(18, (bb[0] + bb[1]) / 2 + 12, roofY - 6.4, bb[3] + 0.35, 0);
    logoPlane(18, bb[0] - 0.35, roofY - 6.4, (bb[2] + bb[3]) / 2, -Math.PI / 2);
    logoPlane(18, bb[1] + 0.35, roofY - 6.4, (bb[2] + bb[3]) / 2, Math.PI / 2);

    // 저층부 포디움(라임스톤 프레임 + 유리 로비 + 옥상 정원)
    if (gfPodium) {
      var pp = cleanRing(gfPodium.p);
      var pH = gfPodium.h;                      // 14.3 m (4F)
      var pbb = bboxOf(pp);
      var pg = new T.ExtrudeGeometry(polyShape(pp), { depth: pH, bevelEnabled: false, steps: 1 });
      pg.computeVertexNormals();
      var pod = new T.Mesh(pg, [MAT.roofWhite, MAT.stone]);
      pod.rotation.x = -Math.PI / 2;
      pod.position.y = GROUND;
      pod.castShadow = true;
      pod.receiveShadow = true;
      scene.add(pod);

      // 석재 코니스(액자 형태의 상단 띠) — 링으로 떠서 옥상 정원을 살린다
      ringMesh(scaledPoly(pp, 1.006), scaledPoly(pp, 0.975), GROUND + pH - 1.05, 1.2, MAT.stone);

      // 가로 띠창 — 두 층 높이의 어두운 유리 띠(포디움 외피에 0.15 m 돌출시켜 읽히게)
      [3.2, 7.0, 10.6].forEach(function (yy) {
        var band = new T.Mesh(boxGeo(pbb[1] - pbb[0] + 0.3, 1.6, pbb[3] - pbb[2] + 0.3), MAT.darkGlass);
        band.position.set((pbb[0] + pbb[1]) / 2, GROUND + yy, (pbb[2] + pbb[3]) / 2);
        band.castShadow = false;
        scene.add(band);
      });

      // 북동 모서리(불정로 쪽) 유리 로비 — 돌출 매스
      var lx = pbb[1] - 14, lz = pbb[2] + 5.5;
      var lobby = meshBox(20, 10.4, 11.4, lx, GROUND + 5.2, lz, MAT.darkGlass);
      lobby.renderOrder = 1;
      meshBox(1.7, 11.6, 12, lx - 10.6, GROUND + 5.8, lz, MAT.stone);
      meshBox(1.7, 11.6, 12, lx + 10.6, GROUND + 5.8, lz, MAT.stone);
      meshBox(23, 1.4, 13, lx, GROUND + 12.1, lz, MAT.stone);

      // 포디움 옥상 정원
      scene.add(flatPoly(scaledPoly(pp, 0.84), GROUND + pH + 0.07, MAT.roofLawn));
    }
  })();

  /* ── 네이버 1784 — 단일 은빛 유리 타워 + 동측 차콜 포디움 + 필로티 ──────
     실물 사진 대조: 아트리움으로 본체를 가르지 않은 하나의 매끈한 직육면체(29F·135 m).
     밝은 실버 세로 루버 커튼월 + 층별 알루미늄 슬래브 띠, 높이 47 % 지점에 한 층짜리
     어두운 유리 띠. 동쪽(정자일로 쪽)에 3~4층 차콜 포디움, 1층은 기둥열(열주)로 띄운다.
     옥상은 은회색 설비·테두리만 두고 R 패드·녹색 잔디는 없앤다. */
  (function naver1784() {
    if (!n1784) return;
    var bb = bboxOf(cleanRing(n1784.p));
    var x0 = bb[0], x1 = bb[1], z0 = bb[2], z1 = bb[3];
    var H = n1784.h;                    // 135
    var baseH = 9.4;                    // 필로티(1~2층) 높이
    var POD_W = 17.5;                   // 동측 차콜 포디움 폭
    var tx0 = x0 + 1.0, tx1 = x1 - POD_W;
    var tz0 = z0 + 1.0, tz1 = z1 - 1.0;
    var tw = tx1 - tx0, td = tz1 - tz0;
    var tcx = (tx0 + tx1) / 2, tcz = (tz0 + tz1) / 2;
    var shaftH = H - baseH;
    var topY = GROUND + H;
    var ALU = MAT.metal(0xc9cfd2, 0.5);
    var PARA = MAT.metal(0xcdd3d6, 0.45);

    /* 1) 필로티 — 4.4 m 들어간 로비 유리 + 외곽 기둥열(열주) */
    meshBox(tw - 8.8, baseH - 1.0, td - 8.8, tcx, GROUND + (baseH - 1.0) / 2, tcz, MAT.darkGlass);
    var colB = new Builder();
    var colGeo = new T.BoxGeometry(0.95, baseH - 1.0, 0.95);
    function colAt(cx, cz) {
      var m = new T.Matrix4();
      m.setPosition(cx, GROUND + (baseH - 1.0) / 2, cz);
      colB.push(colGeo, m, 0x3d4346);
    }
    for (var cx = tx0 + 1.2; cx < tx1 - 0.6; cx += 7.2) { colAt(cx, tz0 + 1.0); colAt(cx, tz1 - 1.0); }
    for (var cz = tz0 + 1.0; cz < tz1 - 0.6; cz += 7.2) { colAt(tx0 + 1.0, cz); colAt(tx1 - 1.0, cz); }
    var colMesh = colB.mesh(MAT.metal(0x41484b, 0.5));
    colMesh.castShadow = true;
    scene.add(colMesh);
    colGeo.dispose();
    // 기준층 슬래브(살짝 내민 소핏)
    meshBox(tw + 1.5, 0.95, td + 1.5, tcx, GROUND + baseH - 0.2, tcz, ALU);

    /* 2) 본체 — 하나의 매끈한 은빛 유리 상자 */
    var shaft = meshBox(tw, shaftH, td, tcx, GROUND + baseH + shaftH / 2, tcz, MAT.glass1784);
    shaft.castShadow = true;
    // 네 귀의 은빛 모서리 기둥 — 상자의 윤곽을 또렷하게
    [[tx0, tz0], [tx1, tz0], [tx0, tz1], [tx1, tz1]].forEach(function (p) {
      meshBox(0.5, shaftH, 0.5, p[0], GROUND + baseH + shaftH / 2, p[1], ALU);
    });
    // 높이 47 % 지점 — 한 층짜리 어두운 유리 띠(피난·설비층)
    meshBox(tw + 0.36, 3.4, td + 0.36, tcx, GROUND + baseH + shaftH * 0.47, tcz, MAT.band1784);

    /* 3) 상단 파라펫 + 옥상 — 은회색 설비와 테두리만 */
    meshBox(tw + 0.6, 1.35, 0.45, tcx, topY + 0.62, tz0 - 0.1, PARA);
    meshBox(tw + 0.6, 1.35, 0.45, tcx, topY + 0.62, tz1 + 0.1, PARA);
    meshBox(0.45, 1.35, td + 0.6, tx0 - 0.1, topY + 0.62, tcz, PARA);
    meshBox(0.45, 1.35, td + 0.6, tx1 + 0.1, topY + 0.62, tcz, PARA);
    scene.add(flatPoly([[tx0 + 0.6, tz0 + 0.6], [tx1 - 0.6, tz0 + 0.6],
      [tx1 - 0.6, tz1 - 0.6], [tx0 + 0.6, tz1 - 0.6]], topY + 0.05, MAT.roofWhite));
    meshBox(12, 3.4, 8, tcx - tw * 0.22, topY + 1.7, tcz + td * 0.18, MAT.metal(0xc3c8ca, 0.62));
    meshBox(6, 2.4, 5, tcx + tw * 0.2, topY + 1.2, tcz - td * 0.2, MAT.metal(0xb9bfc1, 0.66));
    meshBox(3.2, 1.8, 3, tcx + tw * 0.28, topY + 0.9, tcz + td * 0.26, MAT.metal(0xb2b8ba, 0.7));

    /* 4) 상단 NAVER 워드마크 — 사진처럼 타워 꼭대기 모서리에 흰 글자(네 면 모두) */
    logoPlane(26, tx1 - 22, topY - 6.4, tz0 - 0.35, Math.PI);        // 북면
    logoPlane(26, tx1 - 22, topY - 6.4, tz1 + 0.35, 0);              // 남면
    logoPlane(26, tx1 + 0.35, topY - 6.4, tz0 + 22, Math.PI / 2);    // 동면
    logoPlane(26, tx0 - 0.35, topY - 6.4, tz1 - 22, -Math.PI / 2);   // 서면

    /* 5) 동측 차콜 포디움 — 3~4층 낮은 흑회색 상자 */
    var px0 = tx1 - 3.0, px1 = x1 - 0.8;
    var pz0 = z0 + 6.5, pz1 = z1 - 6.5;
    var pH = 15.8;
    var pcx = (px0 + px1) / 2, pcz = (pz0 + pz1) / 2;
    meshBox(px1 - px0, pH, pz1 - pz0, pcx, GROUND + pH / 2, pcz, MAT.charcoalWall);
    meshBox(px1 - px0 + 0.4, 0.55, pz1 - pz0 + 0.4, pcx, GROUND + pH + 0.2, pcz, ALU);
    meshBox(px1 - px0 - 1.2, 0.12, pz1 - pz0 - 1.2, pcx, GROUND + pH + 0.5, pcz, MAT.metal(0x565d60, 0.85));
    meshBox(px1 - px0 + 0.14, 2.4, pz1 - pz0 + 0.14, pcx, GROUND + 3.1, pcz, MAT.darkGlass);
    meshBox(5, 1.9, 4, pcx, GROUND + pH + 1.2, pcz, MAT.metal(0x6f7578, 0.7));
  })();

  /* ── 그 외 건물 — 건물마다 다른 외벽(화이트 주거 / 적벽돌 / 석재 / 차콜 / 우드) ──
     사진 대조: 주거는 흰색~쿨그레이 벽 + 차콜 창 그리드, 학교는 적벽돌 + 베이지 창 띠 + 초록 옥상.
     상가·근린생활은 네 가지 패밀리를 인덱스에 따라 돌려 써 같은 베이지 상자로 보이지 않게 한다. */
  var SHOP_FAMS = ['brick', 'stone', 'charcoal', 'wood'];
  var APT_TINTS = [0xffffff, 0xf4f7f8, 0xe9eef0, 0xf9fbfb];
  D.buildings.forEach(function (b, n) {
    if (b === gfTower || b === gfPodium || b === n1784) return;
    var pts = cleanRing(b.p);
    if (pts.length < 3) return;
    var shape = polyShape(pts);
    var g = new T.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false, steps: 1 });
    g.computeVertexNormals();

    var isLowShop = (b.k === 'commercial' || b.k === 'yes') && b.h < 12;
    var fam = SHOP_FAMS[n % SHOP_FAMS.length];
    var wall, roof;
    if (b.k === 'school') {
      wall = MAT.school;
      roof = MAT.roofGreen;
    } else if (b.k === 'apartments') {
      wall = MAT.apt(APT_TINTS[n % APT_TINTS.length], n % 3 === 2 ? 2 : 1);
      roof = MAT.roofWhite;
    } else if (isLowShop || b.k === 'commercial' || b.k === 'yes' || b.k === 'civic') {
      wall = MAT.shopFamily(fam);
      roof = MAT.roofWhite;
    } else {
      wall = wallMat(b.k, n);
      roof = MAT.roof;
    }
    var mesh = new T.Mesh(g, [roof, wall]);   // 0: 상·하 캡, 1: 옆면
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = GROUND;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // 저층 상가 포디움 — 상부와 다른 패밀리로 톤을 갈라 상가 띠를 읽힌다
    if (!isLowShop && b.h >= 12 && (b.k === 'apartments' || b.k === 'commercial' || b.k === 'civic')) {
      var bb = bboxOf(pts);
      var maxDim = Math.max(bb[1] - bb[0], bb[3] - bb[2], 8);
      var sp = scaledPoly(pts, 1 + 0.9 / maxDim);
      var bg = new T.ExtrudeGeometry(polyShape(sp), { depth: 6.8, bevelEnabled: false, steps: 1 });
      bg.computeVertexNormals();
      var bm = new T.Mesh(bg, [MAT.roofWhite, MAT.shopFamily(SHOP_FAMS[(n + 2) % SHOP_FAMS.length])]);
      bm.rotation.x = -Math.PI / 2;
      bm.position.y = GROUND;
      bm.castShadow = true;
      bm.receiveShadow = true;
      scene.add(bm);
    }

    // 옥상 설비
    if (b.h >= 24) {
      var c = centroidOf(pts);
      meshBox(7, 3.0, 5.5, c[0], GROUND + b.h + 1.5, c[1], MAT.metal(0xbcbdb8, 0.72));
      meshBox(4, 2.0, 3.2, c[0] + 8, GROUND + b.h + 1.0, c[1] + 5, MAT.metal(0xb2b4b0, 0.75));
    }

    var eg = new T.EdgesGeometry(g, 24);
    var lines = new T.LineSegments(eg, edgeMat);
    lines.rotation.x = -Math.PI / 2;
    lines.position.y = GROUND;
    scene.add(lines);
  });

  /* ── Step 3B: 접지 디테일(연석·포장·상가 1층·가로수·수변 식생) ── */
  var detailStats = null;
  if (window.DIORAMA_DETAIL) {
    detailStats = window.DIORAMA_DETAIL.build({
      T: T, scene: scene, D: D, MAT: MAT,
      heightAt: heightAt, GROUND: GROUND, FLOOD: FLOOD, HALF: HALF,
      seed: 20261215
    });
  }

  /* ── 라벨 — 랜드마크는 멀리서도, 단지·학교 이름은 가까이 들어왔을 때만 ──
     이름은 OSM 실측에서 온다: 랜드마크(data.js labels) + 이름 있는 대지 폴리곤(districts).
     화면에서 겹치면 뒤 순위를 감춰 글자가 포개지지 않게 한다. */
  function labelSprite(title, sub, scale) {
    var W = 512, H = sub ? 170 : 128;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 56px -apple-system, "Pretendard", "Noto Sans KR", sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.86)';
    g.shadowColor = 'rgba(255,255,255,0.96)';
    g.shadowBlur = 15;
    g.fillText(title, W / 2, 62);
    g.shadowBlur = 0;
    g.fillStyle = '#3f3c36';
    g.fillText(title, W / 2, 62);
    if (sub) {
      g.font = '400 40px -apple-system, "Pretendard", "Noto Sans KR", sans-serif';
      g.fillStyle = '#6f6a61';
      g.fillText(sub, W / 2, 126);
    }
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.minFilter = T.LinearMipmapLinearFilter;
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    var sp = new T.Sprite(mat);
    var s = scale || 1;
    sp.scale.set(78 * s, 78 * s * (H / W), 1);
    sp.userData = { w: 78 * s, h: 78 * s * (H / W), aspect: W / H, lv: 0, minD: 100, maxD: 1600 };
    return sp;
  }

  function pointInRing(x, z, ring) {
    var hit = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  }

  var leaderMat = new T.LineBasicMaterial({ color: 0x8d887d, transparent: true, opacity: 0.55 });
  var labelSprites = [];

  function addLabel(o) {
    var sp = labelSprite(o.t, o.s, o.sc);
    sp.position.set(o.x, o.y, o.z);
    sp.userData.lv = o.lv;
    sp.userData.minD = o.minD;
    sp.userData.maxD = o.maxD;
    scene.add(sp);
    labelSprites.push(sp);
    if (o.y0 !== undefined) {
      var lg = new T.BufferGeometry().setFromPoints([
        new T.Vector3(o.x, o.y0 + 0.5, o.z),
        new T.Vector3(o.x, o.y + 1.5, o.z)
      ]);
      var ln = new T.Line(lg, leaderMat);
      scene.add(ln);
      sp.userData.leader = ln;
    }
    return sp;
  }

  /* 1) 랜드마크 — 그린팩토리·1784·불정교·탄천 (전경에서도) */
  D.labels.forEach(function (L) {
    addLabel({ t: L.t, s: L.s, x: L.x, y: L.y + 6, z: L.z, y0: L.y0, lv: 0, sc: 0.78, minD: 150, maxD: 1900 });
  });

  /* 2) 단지·학교 — 이름 있는 대지 폴리곤 안의 건물을 묶어 한 이름으로 */
  (function districtLabels() {
    var groups = [];
    (D.districts || []).forEach(function (d) {
      if (!d.n || d.k === 'park') return;
      groups.push({ n: d.n, k: d.k, p: cleanRing(d.p), bld: [] });
    });
    D.buildings.forEach(function (b) {
      var c = centroidOf(cleanRing(b.p));
      groups.forEach(function (g) {
        if (pointInRing(c[0], c[1], g.p)) g.bld.push(b);
      });
    });
    var used = {};
    groups.forEach(function (g) {
      if (g.n === '네이버 그린팩토리' || g.n === '네이버 1784') return;
      if (!g.bld.length) return;
      var sx = 0, sz = 0, top = 0;
      g.bld.forEach(function (b) {
        var c = centroidOf(cleanRing(b.p));
        sx += c[0]; sz += c[1];
        if (b.h > top) top = b.h;
      });
      var nm = g.n.replace('임광보성아파트', '').replace('아파트', '');
      used[nm] = 1;
      used[g.n] = 1;
      addLabel({
        t: nm, s: g.k === 'school' ? '학교' : null,
        x: sx / g.bld.length, z: sz / g.bld.length,
        y: GROUND + top + 17, y0: GROUND + top, lv: 1, sc: 0.56, minD: 95, maxD: 720
      });
    });
    /* 단지 폴리곤 밖에 선 이름 있는 건물 — 더샵스타파크 커뮤니티, 더클래스 효성빌딩 */
    D.buildings.forEach(function (b) {
      if (!b.n || b.n === '네이버 그린팩토리' || b.n === '네이버 1784') return;
      if (b.n.length <= 2 || used[b.n]) return;      // 'A','101' 같은 동 번호는 단지 이름이 대신한다
      var c = centroidOf(cleanRing(b.p));
      var inGroup = false;
      groups.forEach(function (g) { if (pointInRing(c[0], c[1], g.p)) inGroup = true; });
      if (inGroup) return;
      used[b.n] = 1;
      addLabel({
        t: b.n, s: null, x: c[0], z: c[1],
        y: GROUND + b.h + 15, y0: GROUND + b.h, lv: 1, sc: 0.54, minD: 95, maxD: 720
      });
    });
  })();

  /* 거리 페이드 + 일정한 화면 크기 + 겹침 솎아내기.
     스프라이트를 거리에 비례해 키우면 어느 거리에서나 같은 글자 크기로 읽힌다. */
  var _labV = new T.Vector3();
  var _labBoxes = [];
  function updateLabels() {
    var W = window.innerWidth, H = window.innerHeight;
    var tanHalf = Math.tan(camera.fov * Math.PI / 360);
    var order = [];
    for (var i = 0; i < labelSprites.length; i++) {
      var sp = labelSprites[i];
      order.push({ sp: sp, d: sp.position.distanceTo(camera.position), lv: sp.userData.lv });
    }
    order.sort(function (a, b) { return (a.lv - b.lv) || (a.d - b.d); });
    _labBoxes.length = 0;
    for (var k = 0; k < order.length; k++) {
      var s2 = order[k].sp, d = order[k].d, u = s2.userData;
      var o;
      if (u.lv === 1) {
        // 단지·학교 — 가까이 들어왔을 때만(멀리서는 랜드마크만)
        o = d < u.minD ? 0
          : (d < u.minD + 60 ? (d - u.minD) / 60
            : (d > u.maxD ? 0 : (d > u.maxD - 110 ? (u.maxD - d) / 110 : 1)));
      } else {
        // 랜드마크 — 아주 가까이 붙으면 글자가 건물을 덮으므로 거리에 따라 사라진다
        o = d <= u.minD ? 0 : (d >= 430 ? 1 : (d - u.minD) / (430 - u.minD));
      }
      var show = o > 0.04;
      if (show) {
        var pxH = u.lv === 0 ? 34 : 26;
        var hWorld = pxH * 2 * d * tanHalf / H;
        s2.scale.set(hWorld * u.aspect, hWorld, 1);
        var pw = pxH * u.aspect, ph = pxH;
        _labV.copy(s2.position).project(camera);
        if (_labV.z > 1 || _labV.z < -1) {
          show = false;
        } else {
          var cx = (_labV.x * 0.5 + 0.5) * W, cy = (-_labV.y * 0.5 + 0.5) * H;
          var b0 = cx - pw / 2, b1 = cx + pw / 2, b2 = cy - ph / 2, b3 = cy + ph / 2;
          if (b1 < -40 || b0 > W + 40 || b3 < -40 || b2 > H + 40) show = false;
          for (var q = 0; q < _labBoxes.length && show; q++) {
            var p = _labBoxes[q];
            if (b0 < p[1] + 8 && b1 > p[0] - 8 && b2 < p[3] + 6 && b3 > p[2] - 6) show = false;
          }
          if (show) _labBoxes.push([b0, b1, b2, b3]);
        }
      }
      s2.material.opacity = show ? Math.min(1, o * 1.7) : 0;
      s2.visible = show;
      if (u.leader) u.leader.visible = show;
    }
  }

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
    var fs = document.getElementById('f-street');
    if (fs && detailStats) {
      var d = detailStats;
      fs.textContent = '연석 ' + d.curbs + ' · 가로등 ' + d.lamps +
        ' · 가로수 ' + (d.streetTrees + d.gardenTrees + d.willows) +
        ' · 관목 ' + d.shrubs + ' · 갈대 ' + d.reeds;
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

    // 수면 물결 — 노멀맵을 아주 천천히 흘린다
    if (MAT && MAT.tex.water) {
      MAT.tex.water.offset.x += dt * 0.004;
      MAT.tex.water.offset.y += dt * 0.0016;
    }

    if (tween) {
      tween.t += dt * 1000;
      var k = Math.min(1, tween.t / tween.dur);
      var e = ease(k);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTar, tween.toTar, e);
      if (k >= 1) tween = null;
    }

    controls.update();
    updateLabels();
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
    setView: setView, traffic: traffic, detail: detailStats
  };
})();
