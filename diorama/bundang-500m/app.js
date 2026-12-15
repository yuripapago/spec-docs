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

  /* ── 그린팩토리 — 라임스톤 포디움 + 초록 수직 루버 타워 ── */
  (function greenFactory() {
    if (!gfTower) return;
    var pts = cleanRing(gfTower.p);
    var H = gfTower.h;
    var c = centroidOf(pts);
    var bb = bboxOf(pts);

    // 타워 유리체(불규칙 격자 커튼월)
    var g = new T.ExtrudeGeometry(polyShape(pts), { depth: H, bevelEnabled: false, steps: 1 });
    g.computeVertexNormals();
    var tower = new T.Mesh(g, [MAT.roof, MAT.gfGlass]);
    tower.rotation.x = -Math.PI / 2;
    tower.position.y = GROUND;
    tower.castShadow = true;
    tower.receiveShadow = true;
    scene.add(tower);

    // 시그니처 초록 수직 루버(네이버 그린 5색) — 외곽선 모서리를 따라 촘촘히
    var greens = [0x4b7d55, 0x568c5f, 0x3f6f4b, 0x639a68, 0x35604a];
    var B = new Builder();
    var finBottom = 4.4, finTop = H - 1.4, finH = finTop - finBottom;
    var finGeo = new T.BoxGeometry(0.14, finH, 1);
    for (var e = 0; e < pts.length; e++) {
      var a = pts[e], b = pts[(e + 1) % pts.length];
      var dx = b[0] - a[0], dz = b[1] - a[1];
      var len = Math.hypot(dx, dz);
      if (len < 1.5) continue;
      dx /= len; dz /= len;
      var q = new T.Quaternion().setFromEuler(new T.Euler(0, -Math.atan2(dz, dx), 0));
      var i2 = 0;
      for (var d = 0.25; d < len - 0.2; d += 0.46, i2++) {
        var depth = 0.24 + ((e * 3 + i2) % 5) * 0.02;
        var m = new T.Matrix4();
        m.compose(new T.Vector3(a[0] + dx * d, GROUND + finBottom + finH / 2, a[1] + dz * d),
          q, new T.Vector3(1, 1, depth));
        B.push(finGeo, m, greens[(e + i2) % 5]);
      }
    }
    var finMesh = B.mesh(MAT.gfLouver);
    finMesh.castShadow = false;          // 루버가 유리면에 짓는 그림자를 없애 "유리 뒤 초록" 톤을 살린다
    finMesh.receiveShadow = false;
    scene.add(finMesh);
    finGeo.dispose();
    // 유리 베일 — 루버가 유리 안쪽에 있는 실제 구성(외부 단열유리 + 내부 수직루버)
    var veilG = new T.ExtrudeGeometry(polyShape(scaledPoly(pts, 1.006)), { depth: finH + 0.4, bevelEnabled: false });
    var veil = new T.Mesh(veilG, MAT.gfVeil);
    veil.rotation.x = -Math.PI / 2;
    veil.position.y = GROUND + finBottom - 0.2;
    veil.castShadow = false;
    veil.receiveShadow = false;
    scene.add(veil);

    // 상단 파라펫(링 — 옥상 잔디를 덮지 않는다)
    ringMesh(scaledPoly(pts, 1.004), scaledPoly(pts, 0.98), GROUND + H - 0.35, 1.45, MAT.metal(0xd3d4cc, 0.62));

    // 옥상: 잔디 + 헬리패드 + 설비 + 코어 펜트하우스
    var roofY = GROUND + H;
    scene.add(flatPoly(scaledPoly(pts, 0.9), roofY + 0.06, MAT.roofLawn));
    var pad = new T.Mesh(new T.CircleGeometry(7.4, 44), MAT.pad('H'));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(c[0] + 3, roofY + 0.13, c[1] - 2);
    scene.add(pad);
    meshBox(12, 3.4, 9, bb[0] + 14, roofY + 1.7, bb[2] + 12, MAT.metal(0xc4c4bd, 0.7));
    meshBox(5, 2.2, 4, bb[0] + 10, roofY + 1.1, bb[3] - 8, MAT.metal(0xb9bab2, 0.75));
    meshBox(4.4, 2.6, 3.4, bb[0] + 18, roofY + 1.3, bb[3] - 10, MAT.metal(0xb2b4ad, 0.75));

    // 저층부 포디움(라임스톤 프레임 + 유리 로비 + 옥상 정원)
    if (gfPodium) {
      var pp = cleanRing(gfPodium.p);
      var pH = gfPodium.h;                      // 14.3 m (4F)
      var pbb = bboxOf(pp);
      var pg = new T.ExtrudeGeometry(polyShape(pp), { depth: pH, bevelEnabled: false, steps: 1 });
      pg.computeVertexNormals();
      var pod = new T.Mesh(pg, [MAT.roof, MAT.stone]);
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

  /* ── 네이버 1784 — 트리플 스킨 유리 매스 3개 + 깊은 아트리움 2개 ────
     실물(삼우종합건축) 대조: 저반사 유리 커튼월 + 은빛 수직핀 + 알루미늄 층 슬래브,
     매스 사이 아트리움은 3.4 m 들어간 진한 청록 유리 슬롯(내부 층 슬래브·기둥이 비친다),
     저층부(포디움·1~5F)는 타공 메탈 폴딩 패널(Kinetic Facade)로 상부와 질감을 나눈다. */
  (function naver1784() {
    if (!n1784) return;
    var bb = bboxOf(cleanRing(n1784.p));
    var x0 = bb[0], x1 = bb[1], z0 = bb[2], z1 = bb[3];
    var baseH = 8.6;                                // 저층부(파일로티) 높이
    var floorM = MAT.metal(0xb6babc, 0.58);         // 층 슬래브·파라펫(알루미늄)
    var zA = z0 + 3.2, zB = z1 - 3.2;
    var ATM_INSET = 3.4;                            // 아트리움 리세스 깊이(m)

    // 파일로티 — 유리 베이스(2 m 들여 앉힌) + 기준층 슬래브(0.3 m 내민 소핏)
    meshBox(x1 - x0 - 4.0, baseH, z1 - z0 - 4.0, (x0 + x1) / 2, GROUND + baseH / 2,
      (z0 + z1) / 2, MAT.darkGlass);
    meshBox(x1 - x0 + 0.6, 0.9, z1 - z0 + 0.6, (x0 + x1) / 2, GROUND + baseH + 0.45,
      (z0 + z1) / 2, floorM);

    var masses = [
      { x0: x0 + 1.0, x1: x0 + 25.0, top: 22, name: 'podium' },
      { x0: x0 + 33.0, x1: x0 + 64.0, top: 121, name: 'sub' },
      { x0: x0 + 72.0, x1: x1 - 1.0, top: 135, name: 'tower' }
    ];
    var atria = [
      { x0: x0 + 25.0, x1: x0 + 33.0, top: 22 },
      { x0: x0 + 64.0, x1: x0 + 72.0, top: 121 }
    ];

    // 아트리움 — 3.4 m 들어간 유리 슬롯. 안쪽에 층 슬래브·수직 기둥이 들어가
    // 멀리서도 "매스 세 개가 유리 아트리움 두 개로 이어진" 분절이 읽힌다.
    atria.forEach(function (a) {
      var hh = a.top - baseH;
      var wA = a.x1 - a.x0;
      var za = zA + ATM_INSET, zb = zB - ATM_INSET;
      var zc = (za + zb) / 2, xc = (a.x0 + a.x1) / 2;

      // 내부 구조(유리 너머로 보이는 층 슬래브 + 세로 기둥)
      var inner = new Builder();
      var plate = new T.BoxGeometry(wA - 1.6, 0.42, zb - za - 1.2);
      for (var fy = 0; fy < hh - 2.2; fy += 6.4) {
        var mp = new T.Matrix4();
        mp.setPosition(xc, GROUND + baseH + fy + 0.21, zc);
        inner.push(plate, mp, fy < 12 ? 0x8f9a9c : 0xa6afb1);
      }
      plate.dispose();
      var col = new T.BoxGeometry(0.6, hh, 0.6);
      [-0.3, 0.3].forEach(function (fx) {
        var mc = new T.Matrix4();
        mc.setPosition(xc + fx * wA, GROUND + baseH + hh / 2, zc + (zb - za) * 0.18);
        inner.push(col, mc, 0x63706f);
      });
      col.dispose();
      var innerMesh = inner.mesh(new T.MeshStandardMaterial({
        vertexColors: true, roughness: 0.72, metalness: 0.18
      }));
      innerMesh.castShadow = false;
      innerMesh.receiveShadow = true;
      scene.add(innerMesh);

      // 아트리움 유리 — 진한 청록, 살짝 비치는 톤
      var g = boxGeo(wA, hh, zb - za);
      var m = new T.Mesh(g, MAT.atriumDark);
      m.position.set(xc, GROUND + baseH + hh / 2, zc);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);

      // 슬롯 앞·뒤 세로 프레임(유리면을 나누는 기둥)과 매스 경계 기둥
      [za, zb].forEach(function (fz) {
        [-1, 0, 1].forEach(function (fx) {
          meshBox(0.5, hh, 0.5, xc + fx * (wA / 2 - 0.5), GROUND + baseH + hh / 2, fz,
            MAT.metal(0xa9aeb0, 0.55));
        });
      });
      [a.x0, a.x1].forEach(function (fx) {
        meshBox(0.85, hh, zb - za + ATM_INSET * 2, fx, GROUND + baseH + hh / 2, zc,
          MAT.metal(0xb2b6b8, 0.6));
      });
      // 유리 지붕 띠(슬롯 위 덮개)
      meshBox(wA + 1.0, 0.55, zb - za + 1.0, xc, GROUND + a.top + 0.28, zc,
        MAT.metal(0xb2b6b8, 0.5));
    });

    // 매스 3개 — 트리플 스킨 유리 커튼월
    masses.forEach(function (m) {
      var w = m.x1 - m.x0, hh = m.top - baseH;
      var g = boxGeo(w, hh, zB - zA - 0.8);
      var mm = new T.Mesh(g, MAT.glass1784);
      mm.position.set((m.x0 + m.x1) / 2, GROUND + baseH + hh / 2, (zA + zB) / 2);
      mm.castShadow = true;
      mm.receiveShadow = true;
      scene.add(mm);

      // 저층부 키네틱 파사드(타공 메탈 폴딩 패널) — 1~5층 외피, 상부 유리와 질감 대비
      var kTop = Math.min(21.5, m.top - 1.6);
      if (kTop > baseH + 2) {
        var kg = boxGeo(w + 0.7, kTop - baseH, zB - zA + 0.3);
        var km = new T.Mesh(kg, MAT.kinetic);
        km.position.set((m.x0 + m.x1) / 2, GROUND + baseH + (kTop - baseH) / 2, (zA + zB) / 2);
        km.castShadow = true;
        km.receiveShadow = true;
        scene.add(km);
        // 키네틱 띠 상단 마감선(알루미늄 코핑)
        meshBox(w + 0.9, 0.35, zB - zA + 0.5, (m.x0 + m.x1) / 2, GROUND + kTop + 0.16,
          (zA + zB) / 2, floorM);
      }

      // 옥상 슬래브 + 파라펫
      var topY = GROUND + m.top;
      scene.add(flatPoly([[m.x0 + 0.5, zA + 0.5], [m.x1 - 0.5, zA + 0.5],
        [m.x1 - 0.5, zB - 0.5], [m.x0 + 0.5, zB - 0.5]], topY + 0.04, MAT.roof));
      [[m.x0, zA, m.x1, zA], [m.x0, zB, m.x1, zB]].forEach(function (pp) {
        meshBox(pp[2] - pp[0], 1.1, 0.4, (pp[0] + pp[2]) / 2, topY + 0.55, pp[1], floorM);
      });
      [[m.x0, zA, m.x0, zB], [m.x1, zA, m.x1, zB]].forEach(function (pp) {
        meshBox(0.4, 1.1, pp[3] - pp[1], pp[0], topY + 0.55, (pp[1] + pp[3]) / 2, floorM);
      });

      if (m.name === 'tower') {
        // 옥상 태양광 패널 열 + 설비 + 펜트하우스
        var pv = new Builder();
        var pvGeo = new T.BoxGeometry(2.6, 0.1, 1.3);
        var postGeo = new T.BoxGeometry(0.12, 1.0, 0.12);
        for (var r0 = 0; r0 < 4; r0++) {
          for (var c0 = 0; c0 < 5; c0++) {
            var px = m.x0 + 6 + c0 * 5.4, pz = zA + 10 + r0 * 8.4;
            var mx = new T.Matrix4();
            mx.compose(new T.Vector3(px, topY + 1.0, pz),
              new T.Quaternion().setFromEuler(new T.Euler(0.2, 0, 0)), new T.Vector3(1, 1, 1));
            pv.push(pvGeo, mx, 0x3d4a55);
            [-1, 1].forEach(function (sx) {
              var mp = new T.Matrix4();
              mp.setPosition(px + sx * 1.0, topY + 0.5, pz);
              pv.push(postGeo, mp, 0x9fa3a2);
            });
          }
        }
        scene.add(pv.mesh(PV_MAT));
        pvGeo.dispose();
        postGeo.dispose();
        meshBox(11, 3.6, 8, m.x1 - 9, topY + 1.8, zB - 9, MAT.metal(0xb8bbb8, 0.65));
        meshBox(4, 2.2, 3.2, m.x0 + 6, topY + 1.1, zB - 8, MAT.metal(0xafb2af, 0.7));
      }
      if (m.name === 'sub') {
        // 옥상 정원 + 로봇 착륙 패드
        scene.add(flatPoly([[m.x0 + 2, zA + 2], [m.x1 - 2, zA + 2], [m.x1 - 2, zA + 16], [m.x0 + 2, zA + 16]],
          topY + 0.06, MAT.roofLawn));
        var pad = new T.Mesh(new T.CircleGeometry(5.4, 40), MAT.pad('R'));
        pad.rotation.x = -Math.PI / 2;
        pad.position.set((m.x0 + m.x1) / 2, topY + 0.14, zB - 16);
        scene.add(pad);
        meshBox(6, 2.4, 5, m.x0 + 8, topY + 1.2, zB - 8, MAT.metal(0xb8bbb8, 0.65));
      }
      if (m.name === 'podium') {
        scene.add(flatPoly([[m.x0 + 1.5, zA + 1.5], [m.x1 - 1.5, zA + 1.5],
          [m.x1 - 1.5, zB - 1.5], [m.x0 + 1.5, zB - 1.5]], topY + 0.06, MAT.roofLawn));
        meshBox(5, 2.0, 4, m.x0 + 7, topY + 1.0, zB - 7, MAT.metal(0xb8bbb8, 0.7));
      }
    });
  })();

  /* ── 그 외 건물 — 크림/베이지 외벽 + 창·발코니 리듬 + 상가 포디움 ── */
  D.buildings.forEach(function (b, n) {
    if (b === gfTower || b === gfPodium || b === n1784) return;
    var pts = cleanRing(b.p);
    if (pts.length < 3) return;
    var shape = polyShape(pts);
    var g = new T.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false, steps: 1 });
    g.computeVertexNormals();

    var isLowShop = (b.k === 'commercial' || b.k === 'yes') && b.h < 12;
    var wall = isLowShop ? MAT.shop : wallMat(b.k, n);
    var roof = (b.k === 'apartments' || b.k === 'school') ? MAT.roofApt : MAT.roof;
    var mesh = new T.Mesh(g, [roof, wall]);   // 0: 상·하 캡, 1: 옆면
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = GROUND;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // 저층 상가 포디움 톤 구분(2층)
    if (!isLowShop && b.h >= 12 && (b.k === 'apartments' || b.k === 'commercial' || b.k === 'civic')) {
      var bb = bboxOf(pts);
      var maxDim = Math.max(bb[1] - bb[0], bb[3] - bb[2], 8);
      var sp = scaledPoly(pts, 1 + 0.9 / maxDim);
      var bg = new T.ExtrudeGeometry(polyShape(sp), { depth: 6.8, bevelEnabled: false, steps: 1 });
      bg.computeVertexNormals();
      var bm = new T.Mesh(bg, [MAT.roof, MAT.shop]);
      bm.rotation.x = -Math.PI / 2;
      bm.position.y = GROUND;
      bm.castShadow = true;
      bm.receiveShadow = true;
      scene.add(bm);
    }

    // 옥상 설비
    if (b.h >= 24) {
      var c = centroidOf(pts);
      meshBox(7, 3.0, 5.5, c[0], GROUND + b.h + 1.5, c[1], MAT.metal(0xb8b5ac, 0.72));
      meshBox(4, 2.0, 3.2, c[0] + 8, GROUND + b.h + 1.0, c[1] + 5, MAT.metal(0xb0ada4, 0.75));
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
  var labelSprites = [];
  D.labels.forEach(function (L) {
    var sp = labelSprite(L.t, L.s, 0.8);
    sp.position.set(L.x, L.y + 6, L.z);
    scene.add(sp);
    labelSprites.push(sp);
    if (L.y0 !== undefined) {
      var lg = new T.BufferGeometry().setFromPoints([
        new T.Vector3(L.x, L.y0 + 0.5, L.z),
        new T.Vector3(L.x, L.y + 1.5, L.z)
      ]);
      scene.add(new T.Line(lg, leaderMat));
    }
  });

  /* 라벨은 멀리서만 — 가까이 붙으면 글자가 건물보다 커지므로 거리에 따라 사라진다 */
  function updateLabels() {
    for (var li = 0; li < labelSprites.length; li++) {
      var sp = labelSprites[li];
      var d = sp.position.distanceTo(camera.position);
      var o = d < 90 ? 0 : (d > 210 ? 1 : (d - 90) / 120);
      sp.material.opacity = o;
      sp.visible = o > 0.02;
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
