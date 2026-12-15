/* 분당 정자 500m — Step 3B: 접지 디테일
   · 도로 경계: 입체 연석(화강석 경계석) + 거터 띠, 교차로 입구·횡단보도 앞은 턱을 끊는다.
   · 대지 바닥: 단지 포장(블록 엇갈림)·공개공지 보광 타일·건물 앞 포장 띠·화단 테두리로 세분화.
   · 상가: 1층 쇼윈도(따뜻한 실내 톤)·간판 띠·캐노피(어닝)·옥상 파라펫·루프탑 설비.
   · 식생: 가로수(주요 도로 보도 경계) · 단지·공원 조경(다층 수관) · 탄천 수변 버드나무·관목·갈대.
   · 성능: 병합 지오메트리(정점 색) + InstancedMesh 만 쓴다. 계절·날씨·시간대 없음.
   · 좌표계는 app.js 와 같다: 1 unit = 1 m, 대지·도로 높이 GROUND, 물가·둔치는 heightAt(). */
window.DIORAMA_DETAIL = (function () {
  'use strict';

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
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function plen(pts) {
    var L = 0;
    for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }
  function cumOf(pts) {
    var c = [0];
    for (var i = 1; i < pts.length; i++) {
      c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    return c;
  }
  /* 폴리라인 위 거리 s 지점의 좌표·접선 */
  function walkAt(pts, cum, total, s, out) {
    s = clamp(s, 0, total);
    var lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid; else hi = mid;
    }
    var a = pts[lo], b = pts[hi];
    var seg = cum[hi] - cum[lo] || 1;
    var t = (s - cum[lo]) / seg;
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    out.tx = (b[0] - a[0]) / seg;
    out.tz = (b[1] - a[1]) / seg;
    return out;
  }

  function bboxOf(pts) {
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1];
    }
    return [x0, x1, z0, z1];
  }
  function centroidOf(pts) {
    var x = 0, z = 0;
    for (var i = 0; i < pts.length; i++) { x += pts[i][0]; z += pts[i][1]; }
    return [x / pts.length, z / pts.length];
  }
  /* 폴리곤 방향: 반시계(면적 > 0)면 내부가 진행 방향 왼쪽 */
  function signedArea(pts) {
    var a = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }
  function pointInRing(x, z, ring) {
    var hit = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  }
  function scaledPoly(pts, k) {
    var c = centroidOf(pts);
    var out = [];
    for (var i = 0; i < pts.length; i++) out.push([c[0] + (pts[i][0] - c[0]) * k, c[1] + (pts[i][1] - c[1]) * k]);
    return out;
  }
  /* 바깥으로 m 만큼 일정하게 키운 폴리곤(모형 스케일 근사) */
  function growPoly(pts, m) {
    var bb = bboxOf(pts);
    var half = Math.max(bb[1] - bb[0], bb[3] - bb[2], 4) / 2;
    return scaledPoly(pts, 1 + m / half);
  }
  function cleanRing(pts) {
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
      return pts.slice(0, -1);
    }
    return pts;
  }
  function polyShape(pts) {
    var s = new window.THREE.Shape();
    s.moveTo(pts[0][0], -pts[0][1]);
    for (var i = 1; i < pts.length; i++) s.lineTo(pts[i][0], -pts[i][1]);
    s.closePath();
    return s;
  }

  /* ── 지오메트리 병합기(정점 색 · 필요하면 UV 유지) ────── */
  function MB(keepUV) {
    this.p = []; this.n = []; this.c = []; this.uv = [];
    this.keepUV = !!keepUV;
  }
  MB.prototype.push = function (geo, matrix, colorHex) {
    var T = window.THREE;
    var g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    var pa = g.attributes.position.array, na = g.attributes.normal.array;
    var ua = g.attributes.uv ? g.attributes.uv.array : null;
    var col = new T.Color(colorHex === undefined ? 0xffffff : colorHex);
    for (var i = 0, v = 0; i < pa.length; i += 3, v += 2) {
      this.p.push(pa[i], pa[i + 1], pa[i + 2]);
      this.n.push(na[i], na[i + 1], na[i + 2]);
      this.c.push(col.r, col.g, col.b);
      if (this.keepUV) this.uv.push(ua ? ua[v] : 0, ua ? ua[v + 1] : 0);
    }
    g.dispose();
    return this;
  };
  MB.prototype.build = function () {
    var T = window.THREE;
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    if (this.keepUV) g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    return g;
  };

  /* BoxGeometry 를 실제 크기(m)로 편 UV — 재질 타일이 스케일과 맞는다 */
  function uvBox(w, h, d) {
    var T = window.THREE;
    var g = new T.BoxGeometry(w, h, d);
    var uv = g.attributes.uv;
    var fw = [d, d, w, w, w, w];
    var fh = [h, h, d, d, h, h];
    for (var f = 0; f < 6; f++) {
      for (var i = 0; i < 4; i++) {
        var k = f * 4 + i;
        uv.setXY(k, uv.getX(k) * fw[f], uv.getY(k) * fh[f]);
      }
    }
    uv.needsUpdate = true;
    return g;
  }
  function mat4(x, y, z, ry) {
    var T = window.THREE;
    var m = new T.Matrix4().makeRotationY(ry || 0);
    m.setPosition(x || 0, y || 0, z || 0);
    return m;
  }
  /* 폴리곤 외곽을 따라 띠(고리) 압출 — 파사드 띠·캐노피·파라펫 */
  function ringGeo(outer, inner, depth) {
    var T = window.THREE;
    var shape = polyShape(outer);
    var hole = new T.Path();
    hole.moveTo(inner[0][0], -inner[0][1]);
    for (var i = 1; i < inner.length; i++) hole.lineTo(inner[i][0], -inner[i][1]);
    hole.closePath();
    shape.holes.push(hole);
    var g = new T.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false, steps: 1 });
    g.computeVertexNormals();
    return g;
  }
  function bandMatrix(y) {
    var T = window.THREE;
    return new T.Matrix4().makeTranslation(0, y, 0)
      .multiply(new T.Matrix4().makeRotationX(-Math.PI / 2));
  }
  /* 평면 고리(띠) — 압출 없이 바닥에 까는 포장 띠 */
  function ringFlatGeo(outer, inner) {
    var T = window.THREE;
    var shape = polyShape(outer);
    var hole = new T.Path();
    hole.moveTo(inner[0][0], -inner[0][1]);
    for (var i = 1; i < inner.length; i++) hole.lineTo(inner[i][0], -inner[i][1]);
    hole.closePath();
    shape.holes.push(hole);
    return new T.ShapeGeometry(shape);
  }

  function build(ctx) {
    var T = window.THREE;
    var D = ctx.D, scene = ctx.scene, MAT = ctx.MAT;
    var heightAt = ctx.heightAt, GROUND = ctx.GROUND, HALF = ctx.HALF || 250;
    var rnd = rngFactory(ctx.seed || 20261215);

    var stats = {
      curbs: 0, gutters: 0, lamps: 0, signals: 0, shelters: 0,
      shopBands: 0, aprons: 0, planters: 0,
      streetTrees: 0, gardenTrees: 0, willows: 0, shrubs: 0, reeds: 0, tufts: 0,
      roofTrees: 0
    };

    /* 그린팩토리 타워·포디움, 1784 — app.js 가 전용 매스로 만드는 건물 */
    var gfTower = null, n1784 = null, gfPodium = null;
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

    /* ── 물 ───────────────────────────────────────── */
    var water = D.water;
    var wsegs = [];
    for (var wi = 0; wi < water.length; wi++) {
      var wa = water[wi], wb = water[(wi + 1) % water.length];
      wsegs.push([wa[0], wa[1], wb[0], wb[1]]);
    }
    function insideWater(x, z) {
      var hit = false;
      for (var i = 0, j = water.length - 1; i < water.length; j = i++) {
        var xi = water[i][0], zi = water[i][1], xj = water[j][0], zj = water[j][1];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
      }
      return hit;
    }
    function distToWater(x, z) {
      var best = 1e9;
      for (var i = 0; i < wsegs.length; i++) {
        var s = wsegs[i];
        var vx = s[2] - s[0], vz = s[3] - s[1];
        var wx = x - s[0], wz = z - s[1];
        var l2 = vx * vx + vz * vz;
        var t = l2 > 0 ? clamp((wx * vx + wz * vz) / l2, 0, 1) : 0;
        var dx = wx - vx * t, dz = wz - vz * t;
        var d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    }

    /* ── 판정용 폴리곤 목록 ─────────────────────────── */
    function pack(list, keep) {
      var out = [];
      list.forEach(function (it) {
        if (!it.p || it.p.length < 3) return;
        var ring = cleanRing(it.p);
        if (keep && !keep(it)) return;
        out.push({ p: ring, bb: bboxOf(ring), w: it.w || 0, k: it.k, n: it.n, src: it });
      });
      return out;
    }
    var roadAll = pack(D.roads);
    var roadCurb = roadAll.filter(function (r) {
      return (r.w || 0) >= 6 && r.k !== 'service';
    });
    var pathAll = pack(D.paths);
    var bldAll = pack(D.buildings);

    function insideOf(list, x, z, margin) {
      margin = margin || 0;
      for (var i = 0; i < list.length; i++) {
        var q = list[i];
        if (x < q.bb[0] - margin || x > q.bb[1] + margin ||
          z < q.bb[2] - margin || z > q.bb[3] + margin) continue;
        if (pointInRing(x, z, q.p)) return q;
      }
      return null;
    }
    /* 횡단보도 선 — 연석 턱을 끊는 위치 */
    var crossSegs = [];
    D.lines.forEach(function (ln) {
      if (!ln.ft || ln.ft.indexOf('crossing') < 0) return;
      for (var i = 1; i < ln.c.length; i++) {
        crossSegs.push([ln.c[i - 1][0], ln.c[i - 1][1], ln.c[i][0], ln.c[i][1]]);
      }
    });
    function nearCrossing(x, z, r) {
      for (var i = 0; i < crossSegs.length; i++) {
        var s = crossSegs[i];
        var vx = s[2] - s[0], vz = s[3] - s[1];
        var wx = x - s[0], wz = z - s[1];
        var l2 = vx * vx + vz * vz || 1;
        var t = clamp((wx * vx + wz * vz) / l2, 0, 1);
        var dx = wx - vx * t, dz = wz - vz * t;
        if (dx * dx + dz * dz <= r * r) return true;
      }
      return false;
    }
    /* 다른 도로 폴리곤의 경계선에 가까운가 — 교차로 입구에서 연석을 끊는 기준 */
    function nearOtherRoadEdge(x, z, self, r) {
      var r2 = r * r;
      for (var i = 0; i < roadAll.length; i++) {
        var q = roadAll[i];
        if (q === self) continue;
        if (x < q.bb[0] - r || x > q.bb[1] + r || z < q.bb[2] - r || z > q.bb[3] + r) continue;
        var ring = q.p;
        for (var j = 0; j < ring.length; j++) {
          var a = ring[j], b = ring[(j + 1) % ring.length];
          var vx = b[0] - a[0], vz = b[1] - a[1];
          var wx = x - a[0], wz = z - a[1];
          var l2 = vx * vx + vz * vz || 1;
          var t = clamp((wx * vx + wz * vz) / l2, 0, 1);
          var dx = wx - vx * t, dz = wz - vz * t;
          if (dx * dx + dz * dz <= r2) return true;
        }
      }
      return false;
    }

    /* ═══ 1. 도로 경계 — 연석 · 거터 ═══════════════════════ */
    (function curbs() {
      var stones = [], gutters = [];
      var PLATE = ctx.HALF || 250;
      roadCurb.forEach(function (rp) {
        var ring = rp.p;
        var ccw = signedArea(ring) > 0;
        for (var i = 0; i < ring.length; i++) {
          var a = ring[i], b = ring[(i + 1) % ring.length];
          var dx = b[0] - a[0], dz = b[1] - a[1];
          var L = Math.hypot(dx, dz);
          if (L < 0.8) continue;
          var ux = dx / L, uz = dz / L;
          var ox = ccw ? uz : -uz, oz = ccw ? -ux : ux;      // 바깥 방향
          var pieces = Math.max(1, Math.round(L / 2.4));
          for (var k = 0; k < pieces; k++) {
            var t = (k + 0.5) / pieces;
            var mx = a[0] + dx * t, mz = a[1] + dz * t;
            // 판 끝단에서는 길이 끊긴다(모형 밖으로 벽을 세우지 않는다)
            void PLATE;
            if (Math.abs(mx) > PLATE - 3.5 || Math.abs(mz) > PLATE - 3.5) continue;
            // 교차로 입구(다른 도로 폴리곤 안)에는 연석이 없다
            var other = insideOf(roadAll, mx + ox * 0.1, mz + oz * 0.1, 0);
            if (other && other !== rp) continue;
            // 다른 도로 폴리곤과 맞닿는 조인트(교차로 입구·차도 경계)에서는 턱을 끊는다
            if (nearOtherRoadEdge(mx, mz, rp, 1.6)) continue;
            // 물 위(불정교 아래)에는 연석을 세우지 않는다 — 데크가 덮는다
            if (insideWater(mx, mz) || distToWater(mx, mz) < 1.2) continue;
            // 횡단보도 앞은 턱을 낮춘다(연석 끊김)
            if (nearCrossing(mx, mz, 2.4)) continue;
            stones.push({
              x: mx + ox * 0.21, z: mz + oz * 0.21,
              rot: Math.atan2(-uz, ux), len: L / pieces
            });
            gutters.push({
              x: mx - ox * 0.52, z: mz - oz * 0.52,
              rot: Math.atan2(-uz, ux), len: L / pieces
            });
          }
        }
      });

      if (stones.length) {
        var gCurb = uvBox(2.4, 0.235, 0.42);
        gCurb.translate(0, 0.1175, 0);
        var mCurb = new T.InstancedMesh(gCurb, MAT.curb, stones.length);
        mCurb.receiveShadow = true;
        mCurb.castShadow = false;
        var d0 = new T.Object3D();
        for (var s0 = 0; s0 < stones.length; s0++) {
          var st = stones[s0];
          d0.position.set(st.x, heightAt(st.x, st.z) - 0.02, st.z);
          d0.rotation.set(0, st.rot, 0);
          d0.scale.set(st.len / 2.4, 1, 1);
          d0.updateMatrix();
          mCurb.setMatrixAt(s0, d0.matrix);
        }
        mCurb.instanceMatrix.needsUpdate = true;
        mCurb.frustumCulled = false;
        scene.add(mCurb);
        stats.curbs = stones.length;
      }
      if (gutters.length) {
        var gGut = uvBox(2.4, 0.03, 0.55);
        gGut.translate(0, 0.015, 0);
        var mGut = new T.InstancedMesh(gGut, new T.MeshStandardMaterial({
          color: 0x8e887c, roughness: 0.98, metalness: 0.0,
          map: MAT.tex.asphalt
        }), gutters.length);
        mGut.receiveShadow = true;
        mGut.castShadow = false;
        var d1 = new T.Object3D();
        for (var s1 = 0; s1 < gutters.length; s1++) {
          var gt = gutters[s1];
          d1.position.set(gt.x, heightAt(gt.x, gt.z) + 0.065, gt.z);
          d1.rotation.set(0, gt.rot, 0);
          d1.scale.set(gt.len / 2.4, 1, 1);
          d1.updateMatrix();
          mGut.setMatrixAt(s1, d1.matrix);
        }
        mGut.instanceMatrix.needsUpdate = true;
        mGut.frustumCulled = false;
        scene.add(mGut);
        stats.gutters = gutters.length;
      }
    })();

    /* ═══ 1b. 교량 데크 포장 — 콘크리트 상판 위에 차도 아스팔트를 깔아 길로 읽히게 ══ */
    (function bridgeDecks() {
      function sides(pts, w) {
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
      D.bridges.forEach(function (b) {
        if (b.k === 'path') return;
        var pts = b.c;
        if (!pts || pts.length < 2) return;
        var sd = sides(pts, b.w);
        var poly = sd.left.concat(sd.right.slice().reverse());
        var m = new T.Mesh(new T.ShapeGeometry(polyShape(poly)), MAT.asphalt(0xd9d4cb));
        m.rotation.x = -Math.PI / 2;
        m.position.y = GROUND + 0.445;
        m.receiveShadow = true;
        scene.add(m);
      });
    })();

    /* ═══ 2. 대지 바닥 — 단지 포장 · 공개공지 · 건물 앞 포장 · 화단 테두리 ══ */
    var trim = new MB(false);         // 석재·콘크리트 계열(정점 색)
    var apron = new MB(true);         // 보광 타일(UV 유지 — 재질 타일)

    function flatPlate(pts, y, mat, shadow) {
      var m = new T.Mesh(new T.ShapeGeometry(polyShape(pts)), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      if (shadow !== false) m.receiveShadow = true;
      scene.add(m);
      return m;
    }

    (function groundPaving() {
      /* 단지 포장 — landuse=block 은 지금까지 지형 색 그대로였다. 블록 엇갈림 포장으로 깐다. */
      var blocks = [];
      D.greens.forEach(function (gr) {
        if (gr.k !== 'block') return;
        var ring = cleanRing(gr.p);
        if (ring.length < 3) return;
        blocks.push(ring);
        flatPlate(ring, 0.045, MAT.blockPave);
        // 안쪽 녹지(잔디)와 그 테두리 — 단지 안이 전부 포장이면 삭막하다
        flatPlate(scaledPoly(ring, 0.86), 0.058, MAT.lawn);
      });

      /* 화단 테두리 — 잔디·공원 폴리곤 둘레에 낮은 석재 경계(0.2 m) */
      var planterRings = [];
      D.greens.forEach(function (gr) {
        if (gr.k !== 'grass' && gr.k !== 'park') return;
        var ring = cleanRing(gr.p);
        if (ring.length < 3) return;
        var c = centroidOf(ring);
        // 둔치·수변 잔디는 자연 지형이라 석재 테두리를 두지 않는다
        if (distToWater(c[0], c[1]) < 26) return;
        planterRings.push(ring);
      });
      blocks.forEach(function (ring) { planterRings.push(scaledPoly(ring, 0.86)); });

      planterRings.forEach(function (ring) {
        for (var i = 0; i < ring.length; i++) {
          var a = ring[i], b = ring[(i + 1) % ring.length];
          var dx = b[0] - a[0], dz = b[1] - a[1];
          var L = Math.hypot(dx, dz);
          if (L < 1.2) continue;
          var pieces = Math.max(1, Math.round(L / 12));
          var ux = dx / L, uz = dz / L;
          var rot = Math.atan2(-uz, ux);
          for (var k = 0; k < pieces; k++) {
            var t = (k + 0.5) / pieces;
            var mx = a[0] + dx * t, mz = a[1] + dz * t;
            if (insideOf(roadAll, mx, mz, 0)) continue;
            var box = uvBox(L / pieces, 0.2, 0.34);
            box.translate(0, 0.1, 0);
            trim.push(box, mat4(mx, heightAt(mx, mz) + 0.04, mz, rot), 0xcdc6b8);
            box.dispose();
            stats.planters++;
          }
        }
      });

      /* 건물 앞 포장 띠 — 공개공지·전면 포장(3.2 m). 겹칠 때 z-fighting 이 없도록 높이를 미세하게 어긋낸다. */
      bldAll.forEach(function (bp, i) {
        var y = 0.046 + (i % 6) * 0.0022;
        var g = ringFlatGeo(growPoly(bp.p, 3.2), scaledPoly(bp.p, 0.995));
        apron.push(g, bandMatrix(y), 0xffffff);
        g.dispose();
        stats.aprons++;
      });

      /* 공개공지 보광 타일 — 그린팩토리 북측 로비 앞, 1784 동측 출입구 앞 */
      [[-166, -46, 15], [-95, 44, 8]].forEach(function (sp) {
        var disc = new T.Mesh(new T.CircleGeometry(sp[2], 40), MAT.plaza);
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(sp[0], 0.088, sp[1]);
        disc.receiveShadow = true;
        scene.add(disc);
        // 광장 둘레의 낮은 화단 테두리
        var n = 26;
        for (var i = 0; i < n; i++) {
          var a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
          var mx = sp[0] + Math.cos((a0 + a1) / 2) * (sp[2] + 0.2);
          var mz = sp[1] + Math.sin((a0 + a1) / 2) * (sp[2] + 0.2);
          if (insideOf(roadAll, mx, mz, 0) || insideOf(bldAll, mx, mz, 0)) continue;
          var seg = 2 * Math.PI * sp[2] / n + 0.4;
          var tang = (a0 + a1) / 2 + Math.PI / 2;      // 원의 접선 방향
          var box = uvBox(seg, 0.19, 0.32);
          box.translate(0, 0.095, 0);
          trim.push(box, mat4(mx, 0.04, mz,
            Math.atan2(-Math.sin(tang), Math.cos(tang))), 0xcdc6b8);
          box.dispose();
          stats.planters++;
        }
      });
      /* 둔치 바탕 잔디 — 물가와 녹지 폴리곤 사이에 드러난 지형(및및한 단색)을 잔디로 이어 준다.
         6 m 격자로 칸을 만들어, 칸 네 모서리가 모두 둔치 안이고 물이 아닐 때만 깔아 물에 잔디가 들어가지 않는다. */
      (function floodFill() {
        var STEP = 6, b = new MB(true);
        var greenRings = [];
        D.greens.forEach(function (gr) {
          if (gr.k === 'grass' || gr.k === 'park') greenRings.push(cleanRing(gr.p));
        });
        function onGreen(x, z) {
          for (var i = 0; i < greenRings.length; i++) if (pointInRing(x, z, greenRings[i])) return true;
          return false;
        }
        function ok(x, z) {
          var h = heightAt(x, z);
          if (h > GROUND - 0.35) return -1;            // 대지 위는 제외(포장이 덮는다)
          if (h < ctx.FLOOD - 0.7) return -1;          // 물가 모래·수면은 제외
          if (insideWater(x, z)) return -1;
          if (insideOf(pathAll, x, z, 0) || insideOf(roadAll, x, z, 0)) return -1;
          if (onGreen(x, z)) return -1;
          return h;
        }
        for (var gx = -HALF; gx < HALF - STEP; gx += STEP) {
          for (var gz = -HALF; gz < HALF - STEP; gz += STEP) {
            var x0 = gx, x1 = gx + STEP, z0 = gz, z1 = gz + STEP;
            var hc = ok((x0 + x1) / 2, (z0 + z1) / 2);
            if (hc < 0) continue;
            var h00 = ok(x0, z0), h10 = ok(x1, z0), h11 = ok(x1, z1), h01 = ok(x0, z1);
            if (h00 < 0 || h10 < 0 || h11 < 0 || h01 < 0) continue;
            var y = 0.012;
            var ps = [
              [x0, h00 + y, z0], [x1, h10 + y, z0], [x1, h11 + y, z1],
              [x0, h00 + y, z0], [x1, h11 + y, z1], [x0, h01 + y, z1]
            ];
            var geo = new T.BufferGeometry();
            var arr = [];
            ps.forEach(function (p) { arr.push(p[0], p[1], p[2]); });
            geo.setAttribute('position', new T.Float32BufferAttribute(arr, 3));
            geo.setAttribute('uv', new T.Float32BufferAttribute([
              x0, z0, x1, z0, x1, z1, x0, z0, x1, z1, x0, z1], 2));
            geo.computeVertexNormals();
            b.push(geo, null, 0xffffff);
            geo.dispose();
          }
        }
        if (b.p.length) {
          var mesh = new T.Mesh(b.build(), MAT.grass);
          mesh.receiveShadow = true;
          scene.add(mesh);
        }
      })();
    })();

    /* ═══ 3. 상가 — 건물마다 다른 1층 점포 · 간판 · 어닝 · 파라펫 · 루프탑 ═══
       같은 베이지 상자로 보이지 않도록 건물마다 점포 유형(카페·베이커리·편의점·음식점·약국·은행)을
       돌려 쓰고, 간판 띠 색·어닝 색·창 높이·기둥 간격·캐노피 내밀기를 모두 조금씩 다르게 준다. */
    (function retail() {
      var glass = new MB(false);
      /* 점포 유형별 간판/어닝/실내 톤 — 모형 톤을 해치지 않는 채도로 */
      var STYLES = [
        { sign: 0x8a5a3e, awn: 0x96704f, glass: 0x7d7462 },   // 카페 — 우드 브라운
        { sign: 0xd2c2a2, awn: 0xae9469, glass: 0x867b64 },   // 베이커리 — 크림
        { sign: 0x2f7d58, awn: 0x3f6f54, glass: 0x74857a },   // 편의점 — 그린
        { sign: 0xa8443a, awn: 0x7f4a44, glass: 0x7d6a5b },   // 음식점 — 레드
        { sign: 0x3f7f8f, awn: 0x456e79, glass: 0x74858c },   // 약국 — 청록
        { sign: 0x2b3d59, awn: 0x3a465a, glass: 0x6b7b88 },   // 은행 — 네이비
        { sign: 0x6d5a86, awn: 0x61557a, glass: 0x7a7486 },   // 학원 — 퍼플
        { sign: 0x4b5c4a, awn: 0x55644e, glass: 0x73806f }    // 꽃집 — 딥그린
      ];
      var PARA = 0xd5d0c4, FRAME = 0xcfc8b8;
      var shopIdx = 0;

      function isSpecial(b) {
        return b === gfTower || b === gfPodium || b === n1784;
      }

      /* 세로 기동 — 점포 칸을 나누는 기둥(간격은 건물마다 다르다) */
      function piers(ring, yBase, top, spacing) {
        var ccw = signedArea(ring) > 0;
        for (var i = 0; i < ring.length; i++) {
          var a = ring[i], b = ring[(i + 1) % ring.length];
          var dx = b[0] - a[0], dz = b[1] - a[1];
          var L = Math.hypot(dx, dz);
          if (L < 3.2) continue;
          var ux = dx / L, uz = dz / L;
          var ox = ccw ? uz : -uz, oz = ccw ? -ux : ux;
          var n = Math.max(1, Math.round(L / spacing));
          for (var k = 0; k <= n; k++) {
            var t = k / n;
            var mx = a[0] + dx * t + ox * 0.05, mz = a[1] + dz * t + oz * 0.05;
            var hh = top - 0.2;
            var box = uvBox(0.44, hh, 0.32);
            box.translate(0, hh / 2 + 0.2, 0);
            trim.push(box, mat4(mx, yBase, mz, Math.atan2(-uz, ux)), FRAME);
            box.dispose();
          }
        }
      }

      /* 간판 판 — 간판 띠 위에 점포 칸 폭으로 나눠 붙는 작은 사인보드 */
      function signPlaques(ring, y, colorA, colorB, spacing) {
        var ccw = signedArea(ring) > 0;
        for (var i = 0; i < ring.length; i++) {
          var a = ring[i], b = ring[(i + 1) % ring.length];
          var dx = b[0] - a[0], dz = b[1] - a[1];
          var L = Math.hypot(dx, dz);
          if (L < 4) continue;
          var ux = dx / L, uz = dz / L;
          var ox = ccw ? uz : -uz, oz = ccw ? -ux : ux;
          var n = Math.max(1, Math.round(L / spacing));
          for (var k = 0; k < n; k++) {
            if (k % 3 === 2) continue;                 // 한 칸씩 비워 분할을 만든다
            var t = (k + 0.5) / n;
            var mx = a[0] + dx * t + ox * 0.3, mz = a[1] + dz * t + oz * 0.3;
            var w = Math.min(L / n - 0.9, 3.4);
            if (w < 1.2) continue;
            var box = uvBox(w, 0.5, 0.14);
            box.translate(0, 0.25, 0);
            trim.push(box, mat4(mx, y, mz, Math.atan2(-uz, ux)), (k % 2 ? colorB : colorA));
            box.dispose();
          }
        }
      }

      D.buildings.forEach(function (b) {
        if (isSpecial(b)) return;
        var pts = cleanRing(b.p);
        if (pts.length < 3) return;
        var H = b.h;
        var lowShop = H <= 22 && (b.k === 'commercial' || b.k === 'yes' || b.k === 'civic');
        var podium = !lowShop && H >= 12 && (b.k === 'apartments' || b.k === 'commercial' || b.k === 'civic');
        if (!lowShop && !podium) return;
        if (b.k === 'school') return;                 // 학교에는 상가 1층을 두지 않는다

        var st = STYLES[shopIdx % STYLES.length];
        var pi = shopIdx;
        shopIdx++;

        var bb0 = bboxOf(pts);
        var base = lowShop ? pts : scaledPoly(pts, 1 + 0.9 / Math.max(8, Math.max(
          bb0[1] - bb0[0], bb0[3] - bb0[2])));
        var topY = lowShop ? H : 6.8;
        var y0 = GROUND;

        // 1층 쇼윈도 — 건물마다 창 높이·아래틀이 다르다
        var winH = (lowShop ? 1.85 : 1.65) + (pi % 4) * 0.11;
        var yWin = (lowShop ? 1.0 : 1.05) + (pi % 3) * 0.08;
        if (yWin + winH < topY - 0.6) {
          var gw = ringGeo(growPoly(base, 0.07), scaledPoly(base, 0.99), winH);
          glass.push(gw, bandMatrix(y0 + yWin), st.glass);
          gw.dispose();
          [[y0 + yWin - 0.26, 0.26], [y0 + yWin + winH - 0.04, 0.3]].forEach(function (fr) {
            var gf = ringGeo(growPoly(base, 0.2), scaledPoly(base, 0.99), fr[1]);
            trim.push(gf, bandMatrix(fr[0]), FRAME);
            gf.dispose();
          });
        }
        // 간판 띠 — 점포 유형 색, 위에 작은 사인보드를 나눠 붙인다
        var ySign = lowShop ? Math.min(yWin + winH + 0.3, H - 1.4) : 3.2;
        var signH = 0.75 + (pi % 3) * 0.13;
        if (ySign + signH + 0.05 < topY) {
          var gs = ringGeo(growPoly(base, 0.26), scaledPoly(base, 0.99), signH);
          trim.push(gs, bandMatrix(y0 + ySign), st.sign);
          gs.dispose();
          signPlaques(growPoly(base, 0.32), y0 + ySign + 0.22, st.sign, st.awn,
            3.6 + (pi % 3) * 0.8);
          stats.shopBands++;
        }
        // 입구 캐노피(어닝) — 간판 띠 아래로 내밀고, 내밀기와 색이 건물마다 다르다
        var yAwn = ySign - 0.3;
        var ga = ringGeo(growPoly(base, (lowShop ? 0.95 : 0.8) + (pi % 3) * 0.15),
          scaledPoly(base, 0.99), 0.14);
        trim.push(ga, bandMatrix(y0 + yAwn), st.awn);
        ga.dispose();
        // 세로 기동 — 점포 칸 리듬(3.6~5.2 m)
        piers(base, y0, lowShop ? Math.min(3.55, H - 0.8) : 4.6, 3.6 + (pi % 3) * 0.7);
        // 옥상 파라펫
        var gp = ringGeo(growPoly(pts, 0.2), scaledPoly(pts, 0.985), 0.55);
        trim.push(gp, bandMatrix(y0 + H - 0.5), PARA);
        gp.dispose();
        // 루프탑 설비(실외기·탑상형) — 작은 상가에도 한두 기
        var bb = bboxOf(pts);
        var c = centroidOf(pts);
        var w = bb[1] - bb[0], d = bb[3] - bb[2];
        var nUnit = lowShop ? 2 : 1;
        for (var u = 0; u < nUnit; u++) {
          var uw = clamp(w * 0.16, 1.6, 4.2), ud = clamp(d * 0.18, 1.4, 3.4);
          var ux = c[0] + (u === 0 ? -0.18 : 0.2) * w;
          var uz = c[1] + (u === 0 ? 0.16 : -0.2) * d;
          if (!pointInRing(ux, uz, pts)) { ux = c[0]; uz = c[1]; }
          var box = uvBox(uw, 1.5, ud);
          box.translate(0, 0.75, 0);
          trim.push(box, mat4(ux, y0 + H, uz, 0), 0xb9bdb6);
          box.dispose();
          var box2 = uvBox(uw * 0.5, 0.7, ud * 0.5);
          box2.translate(0, 0.35, 0);
          var ux2 = ux + uw * 0.9, uz2 = uz - ud * 0.6;
          if (!pointInRing(ux2, uz2, pts)) { ux2 = ux; uz2 = uz; }
          trim.push(box2, mat4(ux2, y0 + H, uz2, 0), 0xacb0aa);
          box2.dispose();
        }
        // 계단실(탑상형) + 실외기 열 — 옥상이 통으로 비어 보이지 않게
        var sw = clamp(w * 0.13, 2.0, 3.6), sd = clamp(d * 0.13, 2.0, 3.4);
        var sx = c[0] - 0.24 * w, sz = c[1] - 0.26 * d;
        if (!pointInRing(sx, sz, pts)) { sx = c[0]; sz = c[1]; }
        var sb = uvBox(sw, 2.55, sd);
        sb.translate(0, 1.27, 0);
        trim.push(sb, mat4(sx, y0 + H, sz, 0), 0xc8c2b6);
        sb.dispose();
        var scap = uvBox(sw + 0.55, 0.24, sd + 0.55);
        scap.translate(0, 0.12, 0);
        trim.push(scap, mat4(sx, y0 + H + 2.55, sz, 0), 0xbdbaae);
        scap.dispose();
        for (var a2 = 0; a2 < 3; a2++) {
          var ax2 = c[0] + (0.1 + a2 * 0.14) * w, az2 = c[1] + 0.3 * d;
          if (!pointInRing(ax2, az2, pts)) continue;
          var ac = uvBox(1.25, 0.95, 0.85);
          ac.translate(0, 0.48, 0);
          trim.push(ac, mat4(ax2, y0 + H, az2, 0), 0xb4b8b1);
          ac.dispose();
        }
      });

      if (glass.p.length) {
        var gmesh = new T.Mesh(glass.build(), new T.MeshStandardMaterial({
          vertexColors: true, roughness: 0.2, metalness: 0.3,
          emissive: 0x3c3226, emissiveIntensity: 0.34,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        }));
        gmesh.receiveShadow = true;
        scene.add(gmesh);
      }
    })();

    /* ═══ 4. 가로 시설물 — 가로등 · 신호등 · 버스 쉘터 ══════ */
    (function furniture() {
      var PLATE = ctx.HALF || 250;
      var lamps = [], sigs = [];
      var smp = { x: 0, z: 0, tx: 1, tz: 0 };

      D.lines.forEach(function (ln) {
        if (ln.k === 'path') return;
        var w = ln.w || 0;
        if (w < 6) return;
        var pts = ln.c, L = plen(pts), cum = cumOf(pts);
        [1, -1].forEach(function (sg) {
          var off = w / 2 + 1.05;
          var step = ln.k === 'hwy' ? 42 : 34;
          for (var s = (sg > 0 ? 22 : 34); s < L - 12; s += step) {
            walkAt(pts, cum, L, s + (rnd() - 0.5) * 4, smp);
            var rx = -smp.tz, rz = smp.tx;
            var x = smp.x + rx * off * sg, z = smp.z + rz * off * sg;
            if (Math.abs(x) > PLATE - 4 || Math.abs(z) > PLATE - 4) continue;
            if (insideOf(roadAll, x, z, 0)) continue;
            if (insideOf(bldAll, x, z, 0.6)) continue;
            if (insideWater(x, z) || distToWater(x, z) < 1.5) continue;
            // 팔은 도로 쪽(안쪽)을 향한다
            var ax = -rx * sg, az = -rz * sg;
            lamps.push({ x: x, z: z, rot: Math.atan2(-az, ax) });
          }
        });
      });

      /* 신호등 — 횡단보도 양 끝. 팔은 횡단 방향(도로 위)으로 뻗는다 */
      D.lines.forEach(function (ln) {
        if (!ln.ft || ln.ft.indexOf('crossing') < 0) return;
        var pts = ln.c;
        if (pts.length < 2) return;
        var ends = [[pts[0], 1, 1], [pts[pts.length - 1], -1, -1]];
        ends.forEach(function (e) {
          var p = e[0];
          var dxi, dzi;
          if (e[1] > 0) { dxi = pts[1][0] - p[0]; dzi = pts[1][1] - p[1]; }
          else { dxi = pts[pts.length - 2][0] - p[0]; dzi = pts[pts.length - 2][1] - p[1]; }
          var l = Math.hypot(dxi, dzi) || 1;
          var ux = dxi / l, uz = dzi / l;
          var x = p[0] - ux * 1.8, z = p[1] - uz * 1.8;
          if (Math.abs(x) > PLATE - 4 || Math.abs(z) > PLATE - 4) return;
          if (insideWater(x, z) || heightAt(x, z) < GROUND - 0.4) return;
          if (insideOf(bldAll, x, z, 0.8)) return;
          sigs.push({ x: x, z: z, rot: Math.atan2(-uz, ux) });
        });
      });

      /* 가로등 지오메트리(+x = 팔 방향) */
      var lampGeo = (function () {
        var b = new MB(false);
        var cyl = function (rt, rb, h, x, y, z) {
          var g = new T.CylinderGeometry(rt, rb, h, 10, 1);
          g.translate(x, y + h / 2, z);
          b.push(g, null, 0x6f7378);
          g.dispose();
        };
        cyl(0.26, 0.3, 0.55, 0, 0, 0);
        cyl(0.1, 0.15, 8.1, 0, 0.5, 0);
        var arm = new T.BoxGeometry(2.7, 0.15, 0.15);
        arm.translate(1.4, 8.5, 0);
        b.push(arm, null, 0x6f7378);
        arm.dispose();
        var brace = new T.BoxGeometry(1.5, 0.09, 0.09);
        brace.rotateZ(-0.55);
        brace.translate(0.6, 8.1, 0);
        b.push(brace, null, 0x6f7378);
        brace.dispose();
        var head = new T.BoxGeometry(1.15, 0.2, 0.46);
        head.translate(2.55, 8.45, 0);
        b.push(head, null, 0xd8d6ce);
        head.dispose();
        var lens = new T.BoxGeometry(0.95, 0.06, 0.34);
        lens.translate(2.55, 8.33, 0);
        b.push(lens, null, 0xf2eddc);
        lens.dispose();
        return b.build();
      })();

      /* 신호등 지오메트리(+x = 팔 방향) */
      var sigGeo = (function () {
        var b = new MB(false);
        var pole = new T.CylinderGeometry(0.11, 0.14, 5.6, 10, 1);
        pole.translate(0, 2.8, 0);
        b.push(pole, null, 0x63686c);
        pole.dispose();
        var base = new T.CylinderGeometry(0.24, 0.28, 0.4, 10, 1);
        base.translate(0, 0.2, 0);
        b.push(base, null, 0x63686c);
        base.dispose();
        var arm = new T.BoxGeometry(4.4, 0.16, 0.16);
        arm.translate(2.2, 5.45, 0);
        b.push(arm, null, 0x63686c);
        arm.dispose();
        var head = new T.BoxGeometry(0.38, 1.42, 0.38);
        head.translate(4.2, 4.8, 0);
        b.push(head, null, 0x3f4448);
        head.dispose();
        [[0.45, 0xa8503f], [0, 0xbd9a48], [-0.45, 0x4d7c56]].forEach(function (li) {
          var lamp = new T.BoxGeometry(0.26, 0.28, 0.1);
          lamp.translate(4.2, 4.8 + li[0], 0.2);
          b.push(lamp, null, li[1]);
          lamp.dispose();
        });
        var ped = new T.BoxGeometry(0.34, 0.62, 0.3);
        ped.translate(0.05, 3.5, 0.28);
        b.push(ped, null, 0x3f4448);
        ped.dispose();
        return b.build();
      })();

      function scatter(geo, list, matOpts, cast) {
        if (!list.length) return null;
        var mat = new T.MeshStandardMaterial(Object.assign({
          vertexColors: true, roughness: 0.62, metalness: 0.25, envMapIntensity: 0.7
        }, matOpts || {}));
        var mesh = new T.InstancedMesh(geo, mat, list.length);
        mesh.castShadow = cast !== false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        var d = new T.Object3D();
        for (var i = 0; i < list.length; i++) {
          var it = list[i];
          d.position.set(it.x, heightAt(it.x, it.z) + (it.y || 0), it.z);
          d.rotation.set(0, it.rot, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        scene.add(mesh);
        return mesh;
      }
      scatter(lampGeo, lamps, { roughness: 0.5, metalness: 0.4 });
      scatter(sigGeo, sigs, { roughness: 0.55, metalness: 0.35 });
      stats.lamps = lamps.length;
      stats.signals = sigs.length;

      /* 버스 쉘터 — 기존 불정로 정류장 외에 정자일로·불정로 남측에 두 곳 더 */
      function shelter(x, z, rotY) {
        var b = new MB(false);
        var POST = 0x6f7378, ROOF = 0xcfd2cf, GLASSY = 0x8fa2ab;
        var g0 = new T.BoxGeometry(4.4, 0.12, 1.5); g0.translate(0, 0.08, 0); b.push(g0, null, 0xbfbdb4); g0.dispose();
        [-1.9, 1.9].forEach(function (px) {
          [-0.45, 0.55].forEach(function (pz) {
            var pp = new T.BoxGeometry(0.1, 2.5, 0.1); pp.translate(px, 1.3, pz); b.push(pp, null, POST); pp.dispose();
          });
        });
        var rf = new T.BoxGeometry(4.4, 0.12, 1.5); rf.translate(0, 2.58, 0); b.push(rf, null, ROOF); rf.dispose();
        var gl = new T.BoxGeometry(4.2, 1.2, 0.08); gl.translate(0, 1.9, 0.55); b.push(gl, null, GLASSY); gl.dispose();
        var bn = new T.BoxGeometry(3.2, 0.1, 0.4); bn.translate(0, 0.62, -0.1); b.push(bn, null, 0xa9a79e); bn.dispose();
        var sg = new T.BoxGeometry(0.16, 2.2, 0.16); sg.translate(4.6, 1.1, 0); b.push(sg, null, POST); sg.dispose();
        var bd = new T.BoxGeometry(1.1, 0.8, 0.1); bd.translate(4.6, 2.4, 0); b.push(bd, null, 0xdfe3e0); bd.dispose();
        var m = new T.Mesh(b.build(), new T.MeshStandardMaterial({
          vertexColors: true, roughness: 0.85, metalness: 0.1
        }));
        m.position.set(x, heightAt(x, z), z);
        m.rotation.y = rotY;
        m.castShadow = true;
        m.receiveShadow = true;
        scene.add(m);
        stats.shelters++;
      }
      shelter(40, -80.6, 0);            // 불정로 남측(그린팩토리 건너편)
      shelter(-70.4, 96, Math.PI / 2);  // 정자일로 동측
    })();

    /* ═══ 5. 식생 — 가로수 · 단지 조경 · 탄천 수변 ══════════ */
    (function vegetation() {
      var PLATE = ctx.HALF || 250;

      /* 수관 원형 단위 지오메트리 — 구·타원을 겹쳐 2~3단 수관으로 읽히게 */
      function canopyGeo(parts) {
        var b = new MB(false);
        var ico = new T.IcosahedronGeometry(1, 0);
        parts.forEach(function (p) {
          var m = new T.Matrix4().compose(
            new T.Vector3(p[0], p[1], p[2]), new T.Quaternion(),
            new T.Vector3(p[3], p[3] * (p[4] === undefined ? 0.95 : p[4]), p[3]));
          b.push(ico, m, 0xffffff);
        });
        ico.dispose();
        return b.build();
      }
      var GEO = {
        broad: canopyGeo([[0, 0.34, 0, 0.62], [0.34, 0.02, 0.16, 0.46],
          [-0.3, 0.06, -0.2, 0.44], [0.02, 0.66, -0.08, 0.4]]),
        column: canopyGeo([[0, 0.3, 0, 0.44], [0, 0.62, 0, 0.33], [0, 0.04, 0, 0.48],
          [0.2, 0.44, 0.12, 0.28]]),
        willow: canopyGeo([[0, 0.4, 0, 0.5], [0.3, 0.16, 0.1, 0.38], [-0.28, 0.2, -0.12, 0.36],
          [0.08, -0.14, 0.04, 0.34], [-0.12, -0.34, -0.06, 0.26]]),
        shrub: canopyGeo([[0, 0.14, 0, 0.55], [0.3, 0.04, 0.1, 0.38], [-0.25, 0.06, -0.15, 0.34]])
      };
      var trunkGeo = (function () {
        var g = new T.CylinderGeometry(0.62, 1.0, 1, 7, 1, true);
        g.translate(0, 0.5, 0);
        return g;
      })();
      var reedGeo = (function () {
        var b = new MB(false);
        for (var i = 0; i < 11; i++) {
          var a = (i / 11) * Math.PI * 2 + 0.3;
          var g = new T.PlaneGeometry(0.09, 1);
          g.translate(0, 0.5, 0);
          var rr = 0.18 + (i % 3) * 0.09;
          var m = new T.Matrix4().compose(
            new T.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr),
            new T.Quaternion().setFromEuler(new T.Euler(0, a, (i % 4 - 1.5) * 0.13)),
            new T.Vector3(1, 0.72 + (i % 4) * 0.13, 1));
          b.push(g, m, i % 3 === 0 ? 0x9aa06f : (i % 3 === 1 ? 0xa3a878 : 0x8e9566));
          g.dispose();
        }
        return b.build();
      })();
      var tuftGeo = (function () {
        var b = new MB(false);
        for (var i = 0; i < 5; i++) {
          var a = (i / 5) * Math.PI * 2;
          var g = new T.PlaneGeometry(0.5, 0.55);
          g.translate(0, 0.27, 0);
          var m = new T.Matrix4().compose(
            new T.Vector3(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1),
            new T.Quaternion().setFromEuler(new T.Euler(0, a, 0.12)),
            new T.Vector3(1, 1, 1));
          b.push(g, m, 0x87996d);
          g.dispose();
        }
        return b.build();
      })();

      var GREENS = [0x5b7a45, 0x66864e, 0x527041, 0x718a56, 0x4a683b, 0x7b9059, 0x60814a];
      var trunks = [], canopies = { broad: [], column: [], willow: [], shrub: [] };
      var reeds = [], tufts = [];
      var placed = [];        // 최소 간격 검사용

      function farEnough(x, z, minD) {
        var m2 = minD * minD;
        for (var i = 0; i < placed.length; i++) {
          var dx = placed[i][0] - x, dz = placed[i][1] - z;
          if (dx * dx + dz * dz < m2) return false;
        }
        return true;
      }
      function growable(x, z, marginBld) {
        if (Math.abs(x) > PLATE - 2 || Math.abs(z) > PLATE - 2) return false;
        if (insideWater(x, z)) return false;
        if (distToWater(x, z) < 1.6) return false;
        if (insideOf(roadAll, x, z, 0)) return false;
        if (insideOf(bldAll, x, z, marginBld === undefined ? 1.2 : marginBld)) return false;
        return true;
      }
      function addTree(x, z, kind, H, R, lift) {
        var y = heightAt(x, z) + (lift || 0.02);
        var tone = GREENS[Math.floor(rnd() * GREENS.length)];
        trunks.push({ x: x, z: z, y: y, h: H * 0.58, w: clamp(0.11 + H * 0.013, 0.12, 0.32) });
        if (kind === 'column') {
          canopies.column.push({
            x: x, y: y + H * 0.48, z: z,
            sx: R * 0.8, sy: R * 1.45, sz: R * 0.8, c: tone
          });
        } else if (kind === 'willow') {
          canopies.willow.push({
            x: x, y: y + H * 0.5, z: z,
            sx: R, sy: R * 1.3, sz: R, c: tone
          });
        } else {
          canopies.broad.push({
            x: x, y: y + H * 0.48, z: z,
            sx: R, sy: R * 1.05, sz: R, c: tone
          });
        }
        placed.push([x, z]);
      }
      function addShrub(x, z, r, lift) {
        canopies.shrub.push({
          x: x, y: heightAt(x, z) + (lift || 0.04), z: z,
          sx: r, sy: r * 0.72, sz: r, c: GREENS[Math.floor(rnd() * GREENS.length)]
        });
        stats.shrubs++;
      }

      /* 5-1. 가로수 — 주요 도로 보도 경계를 따라 10.5 m 간격 */
      var smp = { x: 0, z: 0, tx: 1, tz: 0 };
      D.lines.forEach(function (ln) {
        if (ln.k === 'path') return;
        var w = ln.w || 0;
        if (w < 6) return;
        var pts = ln.c, L = plen(pts), cum = cumOf(pts);
        [1, -1].forEach(function (sg) {
          var off = w / 2 + 1.25;
          for (var s = 5; s < L - 3; s += 10.5) {
            walkAt(pts, cum, L, s + (rnd() - 0.5) * 2.4, smp);
            var rx = -smp.tz, rz = smp.tx;
            var x = smp.x + rx * off * sg, z = smp.z + rz * off * sg;
            if (!growable(x, z, 1.0)) continue;
            if (!farEnough(x, z, 5.5)) continue;
            var sp = rnd();
            var kind = sp < 0.62 ? 'broad' : (sp < 0.9 ? 'column' : 'broad');
            var H = 6.6 + rnd() * 3.4;
            var R = H * (kind === 'column' ? 0.3 : 0.38) * (0.85 + rnd() * 0.3);
            addTree(x, z, kind, H, R, 0.12);
            stats.streetTrees++;
          }
        });
      });

      /* 5-2. 단지·공원 조경 — 블록·공원 안쪽에 다층 수관 + 화단 관목 */
      D.greens.forEach(function (gr) {
        if (gr.k !== 'block' && gr.k !== 'park' && gr.k !== 'grass') return;
        var ring = cleanRing(gr.p);
        if (ring.length < 3) return;
        var bb = bboxOf(ring);
        var area = Math.abs(signedArea(ring));
        if (area < 260) return;
        var nearWater = distToWater(centroidOf(ring)[0], centroidOf(ring)[1]) < 26;
        var want = nearWater ? 0 : clamp(Math.round(area / 620), 4, 18);
        var got = 0, tries = 0;
        while (got < want && tries < want * 26) {
          tries++;
          var x = bb[0] + rnd() * (bb[1] - bb[0]);
          var z = bb[2] + rnd() * (bb[3] - bb[2]);
          if (!pointInRing(x, z, ring)) continue;
          if (!growable(x, z, 2.4)) continue;
          if (!farEnough(x, z, 8.5)) continue;
          var kind = rnd() < 0.55 ? 'broad' : 'column';
          var H = 6 + rnd() * 5.5;
          var R = H * (kind === 'column' ? 0.29 : 0.4) * (0.85 + rnd() * 0.3);
          addTree(x, z, kind, H, R, 0.055);
          stats.gardenTrees++;
          got++;
        }
        // 화단 관목 — 둘레 안쪽을 따라 낮은 덤불
        var per = 0;
        for (var i = 0; i < ring.length; i++) per += Math.hypot(ring[(i + 1) % ring.length][0] - ring[i][0],
          ring[(i + 1) % ring.length][1] - ring[i][1]);
        var nSh = clamp(Math.round(per / 26), 0, 26);
        for (var k = 0; k < nSh; k++) {
          var s = (k + 0.5) / nSh;
          var acc = 0, seg = 0;
          var target = s * per;
          for (var j = 0; j < ring.length; j++) {
            var a = ring[j], b = ring[(j + 1) % ring.length];
            seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (acc + seg >= target) break;
            acc += seg;
          }
          var aa = ring[j], bb2 = ring[(j + 1) % ring.length];
          var t2 = seg > 0 ? (target - acc) / seg : 0;
          var mx = aa[0] + (bb2[0] - aa[0]) * t2;
          var mz = aa[1] + (bb2[1] - aa[1]) * t2;
          // 폴리곤 안쪽으로 1.6 m
          var cx = centroidOf(ring)[0], cz = centroidOf(ring)[1];
          var vx = cx - mx, vz = cz - mz;
          var vl = Math.hypot(vx, vz) || 1;
          mx += vx / vl * 1.6;
          mz += vz / vl * 1.6;
          if (!growable(mx, mz, 1.6)) continue;
          addShrub(mx, mz, 1.1 + rnd() * 0.7, 0.06);
        }
      });

      /* 5-3. 탄천 둔치 — 수변 버드나무·관목·갈대 클러스터 */
      (function riverbank() {
        var smp2 = { x: 0, z: 0, tx: 1, tz: 0 };
        var ring = cleanRing(water);
        var ccw = signedArea(ring) > 0;
        for (var i = 0; i < ring.length; i++) {
          var a = ring[i], b = ring[(i + 1) % ring.length];
          var dx = b[0] - a[0], dz = b[1] - a[1];
          var L = Math.hypot(dx, dz);
          if (L < 2) continue;
          var ux = dx / L, uz = dz / L;
          var ox = ccw ? uz : -uz, oz = ccw ? -ux : ux;     // 물 밖(둔치) 방향
          for (var s = 0; s < L; s += 4.2) {
            var t = s / L;
            var bx = a[0] + dx * t, bz = a[1] + dz * t;
            var r = rnd();
            if (r < 0.4) {
              // 갈대·물풀 — 물가 1.5~6 m
              var d1 = 1.6 + rnd() * 4.4;
              var px = bx + ox * d1 + (rnd() - 0.5) * 2.6;
              var pz = bz + oz * d1 + (rnd() - 0.5) * 2.6;
              if (insideWater(px, pz) || insideOf(roadAll, px, pz, 0)) continue;
              if (heightAt(px, pz) > ctx.FLOOD + 0.6) continue;
              reeds.push({
                x: px, z: pz, y: heightAt(px, pz) - 0.05,
                rot: rnd() * 6.28, h: 1.15 + rnd() * 0.75, c: 0x9ba170
              });
              stats.reeds++;
            } else if (r < 0.66) {
              // 관목 덤불 — 물가 4~14 m
              var d2 = 4 + rnd() * 10;
              var qx = bx + ox * d2 + (rnd() - 0.5) * 5;
              var qz = bz + oz * d2 + (rnd() - 0.5) * 5;
              if (!growable(qx, qz, 1.2)) continue;
              if (!farEnough(qx, qz, 3.2)) continue;
              addShrub(qx, qz, 1.2 + rnd() * 0.9, 0.05);
              placed.push([qx, qz]);
            } else {
              // 수변 교목·버드나무 — 물가 7~24 m (한 지점에서 두 번 시도)
              for (var att = 0; att < 2; att++) {
                var d3 = 6 + rnd() * 18;
                var wx = bx + ox * d3 + (rnd() - 0.5) * 7;
                var wz = bz + oz * d3 + (rnd() - 0.5) * 7;
                if (!growable(wx, wz, 1.6)) continue;
                if (!farEnough(wx, wz, 6)) continue;
                if (heightAt(wx, wz) > ctx.FLOOD + 1.4) continue;   // 제방 위·대지는 가로수 영역
                var will = rnd() < 0.68;
                var H2 = will ? 7 + rnd() * 3.5 : 6 + rnd() * 4;
                var R2 = H2 * (will ? 0.34 : 0.36);
                addTree(wx, wz, will ? 'willow' : 'broad', H2, R2, 0.03);
                if (will) stats.willows++; else stats.gardenTrees++;
                break;
              }
            }
          }
        }

        /* 둔치 풀 — 자잘한 풀 포기로 잔디 결을 흔든다 */
        var floodArea = [];
        D.greens.forEach(function (gr) {
          if (gr.k === 'grass' && distToWater(centroidOf(cleanRing(gr.p))[0], centroidOf(cleanRing(gr.p))[1]) < 30) {
            floodArea.push(cleanRing(gr.p));
          }
        });
        floodArea.forEach(function (ring2) {
          var bb = bboxOf(ring2);
          var want = clamp(Math.round(Math.abs(signedArea(ring2)) / 130), 10, 70);
          for (var k = 0; k < want; k++) {
            var x = bb[0] + rnd() * (bb[1] - bb[0]);
            var z = bb[2] + rnd() * (bb[3] - bb[2]);
            if (!pointInRing(x, z, ring2)) continue;
            if (!growable(x, z, 1.0)) continue;
            tufts.push({
              x: x, z: z, y: heightAt(x, z) + 0.02,
              rot: rnd() * 6.28, s: 0.8 + rnd() * 0.9
            });
            stats.tufts++;
          }
        });
      })();

      /* 5-4. 대형 건물 둘레 조경 — 그린팩토리·1784·주상복합 전면
         (건물 밖 4~18 m 띠에 교목·관목. 도로·보도 위는 제외) */
      (function buildingSkirts() {
        D.buildings.forEach(function (b) {
          if (b.h < 20) return;
          var ring = cleanRing(b.p);
          if (ring.length < 3) return;
          var bb = bboxOf(ring);
          var area = Math.abs(signedArea(ring));
          var want = clamp(Math.round(Math.sqrt(area) / 5.5), 5, 16);
          var got = 0, tries = 0;
          while (got < want && tries < want * 34) {
            tries++;
            var x = bb[0] - 17 + rnd() * (bb[1] - bb[0] + 34);
            var z = bb[2] - 17 + rnd() * (bb[3] - bb[2] + 34);
            if (pointInRing(x, z, ring)) continue;
            if (!growable(x, z, 2.2)) continue;
            if (!farEnough(x, z, 8.5)) continue;
            var kind = rnd() < 0.62 ? 'broad' : 'column';
            var H3 = 6.5 + rnd() * 4.5;
            var R3 = H3 * (kind === 'column' ? 0.29 : 0.4) * (0.85 + rnd() * 0.3);
            addTree(x, z, kind, H3, R3, 0.06);
            stats.gardenTrees++;
            got++;
          }
          // 건물 모서리 화단 관목 — 가까이에서도 경계가 읽히게
          for (var i = 0; i < ring.length; i += 2) {
            var p0 = ring[i], p1 = ring[(i + 1) % ring.length];
            var mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
            var cx = centroidOf(ring)[0], cz = centroidOf(ring)[1];
            var vx = mx - cx, vz = mz - cz, vl = Math.hypot(vx, vz) || 1;
            mx += vx / vl * 2.6;
            mz += vz / vl * 2.6;
            if (!growable(mx, mz, 1.8)) continue;
            addShrub(mx, mz, 0.9 + rnd() * 0.6, 0.06);
          }
        });
      })();

      /* 5-5. 그린팩토리 포디움 옥상 정원 — 작은 교목(지상과 분리된 육상 조경) */
      (function roofGarden() {
        if (!gfPodium || !gfTower) return;
        var pp = scaledPoly(cleanRing(gfPodium.p), 0.78);
        var roofY = GROUND + gfPodium.h + 0.07;
        var bb = bboxOf(pp);
        var towerRing = cleanRing(gfTower.p);
        for (var k = 0; k < 7; k++) {
          var x = bb[0] + rnd() * (bb[1] - bb[0]);
          var z = bb[2] + rnd() * (bb[3] - bb[2]);
          if (!pointInRing(x, z, pp)) continue;
          if (pointInRing(x, z, towerRing)) continue;      // 타워가 뚫고 올라온 자리
          var H4 = 3.2 + rnd() * 1.8, R4 = H4 * 0.42;
          trunks.push({ x: x, z: z, y: roofY, h: H4 * 0.55, w: 0.11 });
          canopies.broad.push({
            x: x, y: roofY + H4 * 0.5, z: z, sx: R4, sy: R4 * 1.05, sz: R4,
            c: GREENS[Math.floor(rnd() * GREENS.length)]
          });
          stats.roofTrees++;
        }
      })();

      /* ── 인스턴스로 굽는다 ─────────────────────────── */
      var trunkMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
      if (trunks.length) {
        var tm = new T.InstancedMesh(trunkGeo, trunkMat, trunks.length);
        tm.castShadow = true; tm.receiveShadow = true; tm.frustumCulled = false;
        var dd = new T.Object3D(), col = new T.Color();
        for (var ti = 0; ti < trunks.length; ti++) {
          var tr = trunks[ti];
          dd.position.set(tr.x, tr.y, tr.z);
          dd.rotation.set(0, rnd() * 6.28, 0);
          dd.scale.set(tr.w, tr.h, tr.w);
          dd.updateMatrix();
          tm.setMatrixAt(ti, dd.matrix);
          col.setHex(0x7a6a58).offsetHSL(0, 0, (rnd() - 0.5) * 0.05);
          tm.setColorAt(ti, col);
        }
        tm.instanceMatrix.needsUpdate = true;
        if (tm.instanceColor) tm.instanceColor.needsUpdate = true;
        scene.add(tm);
      }
      Object.keys(canopies).forEach(function (key) {
        var list = canopies[key];
        if (!list.length) return;
        var mat = new T.MeshStandardMaterial({
          vertexColors: true, roughness: 0.95, metalness: 0.0, flatShading: true
        });
        var mesh = new T.InstancedMesh(GEO[key], mat, list.length);
        mesh.castShadow = key !== 'shrub';
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        var d = new T.Object3D(), c = new T.Color();
        for (var i = 0; i < list.length; i++) {
          var it = list[i];
          d.position.set(it.x, it.y, it.z);
          d.rotation.set(0, rnd() * 6.28, 0);
          d.scale.set(it.sx, it.sy, it.sz);
          d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
          c.setHex(it.c).offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05);
          mesh.setColorAt(i, c);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        scene.add(mesh);
      });
      if (reeds.length) {
        var rm = new T.InstancedMesh(reedGeo, new T.MeshStandardMaterial({
          vertexColors: true, roughness: 0.95, metalness: 0.0, side: T.DoubleSide
        }), reeds.length);
        rm.castShadow = false; rm.receiveShadow = true; rm.frustumCulled = false;
        var dr = new T.Object3D();
        for (var ri = 0; ri < reeds.length; ri++) {
          var rr = reeds[ri];
          dr.position.set(rr.x, rr.y, rr.z);
          dr.rotation.set(0, rr.rot, 0);
          dr.scale.set(1.5 + rnd() * 1.1, rr.h, 1.5 + rnd() * 1.1);
          dr.updateMatrix();
          rm.setMatrixAt(ri, dr.matrix);
        }
        rm.instanceMatrix.needsUpdate = true;
        scene.add(rm);
      }
      if (tufts.length) {
        var fm = new T.InstancedMesh(tuftGeo, new T.MeshStandardMaterial({
          vertexColors: true, roughness: 0.97, metalness: 0.0, side: T.DoubleSide,
          flatShading: true
        }), tufts.length);
        fm.castShadow = false; fm.receiveShadow = true; fm.frustumCulled = false;
        var df = new T.Object3D();
        for (var fi = 0; fi < tufts.length; fi++) {
          var tf = tufts[fi];
          df.position.set(tf.x, tf.y, tf.z);
          df.rotation.set(0, tf.rot, 0);
          df.scale.set(tf.s, tf.s, tf.s);
          df.updateMatrix();
          fm.setMatrixAt(fi, df.matrix);
        }
        fm.instanceMatrix.needsUpdate = true;
        scene.add(fm);
      }
    })();

    /* ── 병합 메시 등록 ─────────────────────────────── */
    if (trim.p.length) {
      var trimMesh = new T.Mesh(trim.build(), new T.MeshStandardMaterial({
        vertexColors: true, roughness: 0.88, metalness: 0.02
      }));
      trimMesh.castShadow = true;
      trimMesh.receiveShadow = true;
      scene.add(trimMesh);
    }
    if (apron.p.length) {
      var apronMesh = new T.Mesh(apron.build(), MAT.plaza);
      apronMesh.receiveShadow = true;
      scene.add(apronMesh);
    }

    return stats;
  }

  return { build: build };
})();
