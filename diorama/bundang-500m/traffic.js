/* 분당 정자 500m — Step 2: 실측 도로·보행로 위의 미니어처 차량과 출퇴근 인파
   · 경로: data.js 의 중심선(lines) — OSM 실측 도로·보행로. 1 unit = 1 m.
   · 차량: 로우폴리 지오메트리를 하나로 병합하고 InstancedMesh 로 그린다(종류당 draw call 1).
   · 보행자: 살짝 굵은 '핀 피플' 실루엣(1.9 m)을 InstancedMesh 로.
   · 조명은 app.js 의 단일 스튜디오 조명 그대로. 계절·날씨·시간대 없음.
   · 움직임은 app.js 루프가 update(dt) 를 불러 진행한다(재생/일시정지). */
window.DIORAMA_TRAFFIC = (function () {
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
  function smooth(t) { return t * t * (3 - 2 * t); }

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

  /* 경로 위 거리 s 의 좌표와 진행 방향 단위벡터 */
  function sample(route, s, out) {
    var cum = route.cum, pts = route.pts;
    s = ((s % route.len) + route.len) % route.len;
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

  /* 진행 방향 오른쪽으로 d 만큼 띄운 폴리라인 */
  function offsetLine(pts, d) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], d1, d2;
      if (i === 0) d1 = d2 = [pts[1][0] - p[0], pts[1][1] - p[1]];
      else if (i === pts.length - 1) d1 = d2 = [p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]];
      else {
        d1 = [p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]];
        d2 = [pts[i + 1][0] - p[0], pts[i + 1][1] - p[1]];
      }
      var l1 = Math.hypot(d1[0], d1[1]) || 1, l2 = Math.hypot(d2[0], d2[1]) || 1;
      var tx = d1[0] / l1 + d2[0] / l2, tz = d1[1] / l1 + d2[1] / l2;
      var tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      out.push([p[0] - tz * d, p[1] + tx * d]);   // 오른쪽 = (-tz, tx)
    }
    return out;
  }

  /* ── 지오메트리 병합기(정점 색) ─────────────────────── */
  function GB() { this.p = []; this.n = []; this.c = []; }
  GB.prototype.add = function (geo, colorHex, mat) {
    var g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (mat) g.applyMatrix4(mat);
    var pa = g.attributes.position.array, na = g.attributes.normal.array;
    var col = new window.THREE.Color(colorHex);
    for (var i = 0; i < pa.length; i += 3) {
      this.p.push(pa[i], pa[i + 1], pa[i + 2]);
      this.n.push(na[i], na[i + 1], na[i + 2]);
      this.c.push(col.r, col.g, col.b);
    }
    g.dispose();
    return this;
  };
  GB.prototype.build = function (T) {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    return g;
  };

  function M(T, x, y, z, rx, ry, rz, sx, sy, sz) {
    var m = new T.Matrix4();
    var q = new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0));
    m.compose(new T.Vector3(x || 0, y || 0, z || 0), q,
      new T.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
    return m;
  }

  /* ── 차량·자전거 지오메트리(로컬 +x 가 진행 방향) ──── */
  function vehicleGeoms(T) {
    var GLASS = 0x333b44, TIRE = 0x2b2b2c, LAMP = 0xf5f2e8, TAIL = 0x8d3a33,
        WHITE = 0xffffff, ROOF = 0xd9d7d0, DARK = 0x24262a;
    var WHEEL = new T.CylinderGeometry(1, 1, 1, 10, 1);

    function wheel(gb, r, w, x, y, z) {
      gb.add(WHEEL, TIRE, M(T, x, y, z, Math.PI / 2, 0, 0, r, w, r));
    }

    // 버스 11.0 × 2.5 × 3.2 (경기 광역·성남 시내·마을)
    function bus() {
      var gb = new GB();
      gb.add(new T.BoxGeometry(11.0, 0.45, 2.5), WHITE, M(T, 0, 0.52, 0));
      gb.add(new T.BoxGeometry(10.9, 2.2, 2.5), WHITE, M(T, -0.05, 1.85, 0));
      gb.add(new T.BoxGeometry(9.3, 0.95, 2.54), GLASS, M(T, -0.35, 2.36, 0));      // 창띠
      gb.add(new T.BoxGeometry(0.1, 1.25, 2.32), GLASS, M(T, 5.46, 2.24, 0));       // 앞유리
      gb.add(new T.BoxGeometry(0.1, 0.95, 2.26), GLASS, M(T, -5.5, 2.44, 0));       // 뒷유리
      gb.add(new T.BoxGeometry(10.7, 0.18, 2.34), ROOF, M(T, -0.1, 3.06, 0));       // 지붕
      gb.add(new T.BoxGeometry(2.2, 0.26, 1.5), ROOF, M(T, -1.6, 3.24, 0));         // 루프 에어컨
      gb.add(new T.BoxGeometry(0.06, 0.3, 1.5), DARK, M(T, 5.44, 2.96, 0));         // 행선판
      gb.add(new T.BoxGeometry(0.07, 1.85, 0.92), GLASS, M(T, 2.62, 1.9, 1.26));    // 출입문
      gb.add(new T.BoxGeometry(0.07, 1.85, 0.92), GLASS, M(T, -2.4, 1.9, 1.26));
      gb.add(new T.BoxGeometry(0.09, 0.24, 0.5), LAMP, M(T, 5.48, 0.86, 0.86));     // 전조등
      gb.add(new T.BoxGeometry(0.09, 0.24, 0.5), LAMP, M(T, 5.48, 0.86, -0.86));
      gb.add(new T.BoxGeometry(0.09, 0.2, 0.44), TAIL, M(T, -5.5, 1.0, 0.88));
      gb.add(new T.BoxGeometry(0.09, 0.2, 0.44), TAIL, M(T, -5.5, 1.0, -0.88));
      wheel(gb, 0.52, 0.3, 3.55, 0.52, 1.13);
      wheel(gb, 0.52, 0.3, 3.55, 0.52, -1.13);
      wheel(gb, 0.52, 0.3, -3.3, 0.52, 1.13);
      wheel(gb, 0.52, 0.3, -3.3, 0.52, -1.13);
      return gb.build(T);
    }

    // 승용차 4.5 × 1.8 × 1.55
    function car() {
      var gb = new GB();
      gb.add(new T.BoxGeometry(4.5, 0.62, 1.8), WHITE, M(T, 0, 0.72, 0));
      gb.add(new T.BoxGeometry(1.55, 0.24, 1.72), WHITE, M(T, 1.35, 1.06, 0));       // 보닛
      gb.add(new T.BoxGeometry(2.35, 0.58, 1.66), WHITE, M(T, -0.25, 1.28, 0));      // 캐빈
      gb.add(new T.BoxGeometry(2.12, 0.36, 1.7), GLASS, M(T, -0.25, 1.3, 0));        // 유리띠
      gb.add(new T.BoxGeometry(0.08, 0.16, 0.42), LAMP, M(T, 2.24, 0.8, 0.58));
      gb.add(new T.BoxGeometry(0.08, 0.16, 0.42), LAMP, M(T, 2.24, 0.8, -0.58));
      gb.add(new T.BoxGeometry(0.08, 0.14, 0.38), TAIL, M(T, -2.24, 0.86, 0.6));
      gb.add(new T.BoxGeometry(0.08, 0.14, 0.38), TAIL, M(T, -2.24, 0.86, -0.6));
      wheel(gb, 0.33, 0.22, 1.42, 0.33, 0.87);
      wheel(gb, 0.33, 0.22, 1.42, 0.33, -0.87);
      wheel(gb, 0.33, 0.22, -1.42, 0.33, 0.87);
      wheel(gb, 0.33, 0.22, -1.42, 0.33, -0.87);
      return gb.build(T);
    }

    // 택시 = 승용차 + 지붕 표시등
    function taxi() {
      var gb = new GB();
      gb.add(car(), WHITE, null);
      gb.add(new T.BoxGeometry(0.56, 0.2, 0.3), 0xd7b349, M(T, -0.3, 1.66, 0));
      return gb.build(T);
    }

    // 배달 오토바이 2.1 × 0.8 × (라이더 포함 1.6)
    function moto() {
      var gb = new GB();
      gb.add(new T.BoxGeometry(1.15, 0.17, 0.22), 0x2f3238, M(T, 0, 0.62, 0));       // 프레임
      gb.add(new T.BoxGeometry(0.62, 0.14, 0.3), DARK, M(T, -0.22, 0.82, 0));        // 시트
      gb.add(new T.BoxGeometry(0.22, 0.5, 0.34), WHITE, M(T, 0.62, 0.92, 0));        // 카울
      gb.add(new T.BoxGeometry(0.5, 0.48, 0.46), 0x2c6f68, M(T, -0.72, 1.15, 0));    // 배달통
      gb.add(new T.BoxGeometry(0.44, 0.46, 0.46), 0x35405a, M(T, -0.12, 1.0, 0));    // 라이더 다리
      gb.add(new T.BoxGeometry(0.38, 0.56, 0.44), 0x2f3540, M(T, 0.06, 1.32, 0));    // 라이더 상체
      gb.add(new T.SphereGeometry(0.17, 8, 6), 0xe7e4dc, M(T, 0.1, 1.64, 0));        // 헬멧
      gb.add(new T.BoxGeometry(0.9, 0.05, 0.05), 0x3a3d43, M(T, 0.42, 1.05, 0.2));
      gb.add(new T.BoxGeometry(0.9, 0.05, 0.05), 0x3a3d43, M(T, 0.42, 1.05, -0.2));
      wheel(gb, 0.3, 0.1, 0.72, 0.3, 0);
      wheel(gb, 0.3, 0.1, -0.7, 0.3, 0);
      return gb.build(T);
    }

    // 자전거(탄천) — 라이더는 핀 피플 인스턴스로 얹는다
    function bike() {
      var gb = new GB();
      var RIM = 0x3b3f45, FR = 0x8a8f96;
      gb.add(new T.TorusGeometry(0.34, 0.028, 4, 12), RIM, M(T, 0.52, 0.34, 0));
      gb.add(new T.TorusGeometry(0.34, 0.028, 4, 12), RIM, M(T, -0.52, 0.34, 0));
      gb.add(new T.BoxGeometry(0.86, 0.05, 0.05), FR, M(T, 0, 0.62, 0));
      gb.add(new T.BoxGeometry(0.05, 0.42, 0.05), FR, M(T, -0.44, 0.56, 0, 0, 0, 0.3));
      gb.add(new T.BoxGeometry(0.05, 0.62, 0.05), FR, M(T, 0.5, 0.6, 0, 0, 0, -0.18));
      gb.add(new T.BoxGeometry(0.22, 0.06, 0.13), 0x2f3238, M(T, -0.44, 0.88, 0));
      gb.add(new T.BoxGeometry(0.04, 0.04, 0.4), FR, M(T, 0.46, 0.95, 0));
      return gb.build(T);
    }

    return { bus: bus(), car: car(), taxi: taxi(), moto: moto(), bike: bike() };
  }

  /* ── 팔레트 ────────────────────────────────────────── */
  var BUS_COLORS = [0xc2453b, 0xc2453b, 0xc2453b, 0x4d7a58, 0x4d7a58, 0xd2ae4e, 0x4d7a58];
  var CAR_COLORS = [0xe9e7e1, 0xdedcd5, 0xc7c6c1, 0x70737a, 0x2d2e31, 0x39485f,
                    0x8d3f38, 0x48607f, 0xb9b7ad, 0xf2f1ec];
  var TAXI_COLORS = [0xdcdcd6, 0xe4e2da, 0xb9bec4];
  var MOTO_COLORS = [0x3b6f8c, 0x8a5a3c, 0x46503f, 0x6b3a44, 0x35405a];
  var COAT_COLORS = [0x2f3a4a, 0x4a4f58, 0x7a6a58, 0x6d7269, 0xa8a29a, 0x5a6b7a,
                     0x9a5f52, 0x3f5045, 0xc4beb2, 0x2b2b30, 0x6d7f8c, 0x8a8478, 0x394a5e, 0x5b4e47];
  var SKIN = [0xe0c8a8, 0xd8bd9b, 0xcaa987, 0xe6d1b4];

  /* ── 본체 ──────────────────────────────────────────── */
  function create(ctx) {
    var T = ctx.T, scene = ctx.scene, GROUND = ctx.ground, terrainY = ctx.heightAt;
    var lines = ctx.lines || [];
    var rnd = rngFactory(ctx.seed || 20261215);

    /* 다리 위 높이: 교량 중심선 폭 안쪽이면 데크(램프 10 m) */
    var decks = (ctx.bridges || []).map(function (b) {
      var pts = b.c, w = b.w, len = plen(pts);
      return { pts: pts, w: w, len: len, main: b.k !== 'path' };
    });

    function deckY(x, z, mainOnly) {
      var best = -1e9;
      for (var i = 0; i < decks.length; i++) {
        var d = decks[i];
        if (mainOnly && !d.main) continue;
        var top = d.main ? GROUND + 0.42 : GROUND + 0.72;
        for (var j = 1; j < d.pts.length; j++) {
          var ax = d.pts[j - 1][0], az = d.pts[j - 1][1];
          var bx = d.pts[j][0], bz = d.pts[j][1];
          var vx = bx - ax, vz = bz - az;
          var l2 = vx * vx + vz * vz || 1;
          var t = ((x - ax) * vx + (z - az) * vz) / l2;
          if (t < -0.02 || t > 1.02) continue;
          var px = ax + vx * Math.max(0, Math.min(1, t));
          var pz = az + vz * Math.max(0, Math.min(1, t));
          if (Math.hypot(x - px, z - pz) > d.w / 2 - 0.6) continue;
          if (top > best) best = top;
        }
      }
      return best;
    }

    /* 교량 진입부 램프: 데크 높이와 지형 사이를 12 m 구간에서 부드럽게 */
    function surfaceY(x, z) {
      var deck = deckY(x, z, true);
      var base = terrainY(x, z);
      if (deck < -1e8) return base;
      var md = 1e9;
      for (var i = 0; i < decks.length; i++) {
        var d = decks[i];
        if (!d.main) continue;
        md = Math.min(md,
          Math.hypot(x - d.pts[0][0], z - d.pts[0][1]),
          Math.hypot(x - d.pts[d.pts.length - 1][0], z - d.pts[d.pts.length - 1][1]));
      }
      var rampT = md < 12 ? smooth(md / 12) : 1;
      return Math.max(base, base + (deck - base) * rampT);
    }

    /* 보행자: 보행교를 건널 때는 다리 데크 높이를 쓴다(둔치 사람은 지형 그대로) */
    function pedSurface(x, z, onBridge) {
      var base = terrainY(x, z);
      if (!onBridge) return base;
      var d = deckY(x, z, false);
      return d < -1e8 ? base : Math.max(base, d);
    }

    /* ── 경로 ───────────────────────────────────────── */
    var TWO_WAY = { '불정로': 1, '정자일로': 1, '불정로23번길': 1 };
    /* 성남대로는 모델에서 두 carriageway 를 각각 한 방향으로 다룬다(차량 진행 유지) —
       중앙선 대신 차선 점선·가장자리 실선으로 읽힌다. */

    var roadRoutes = [];
    lines.forEach(function (ln) {
      if (!ln.c || ln.c.length < 2) return;
      if (ln.k === 'path') return;
      if (ln.w < 6) return;
      var pts = ln.c;
      var L = plen(pts);
      if (L < 45) return;
      roadRoutes.push({
        name: ln.n || '', kind: ln.k, w: ln.w, br: ln.br, pts: pts, len: L, cum: cumOf(pts)
      });
    });

    /* ── 노면 표시 — 중앙선(황색 복선)·차선 점선·가장자리 실선 ──────
       한 장의 InstancedMesh(인스턴스 색)로 모두 그린다. 교차로 안쪽은 비운다. */
    (function laneMarks() {
      var lm = { x: 0, z: 0, tx: 1, tz: 0 };
      var marks = [];
      var WHITE = 0xdedacf, YELLOW = 0xd2ae56;

      function onOtherRoad(x, z, self, pad) {
        for (var i = 0; i < roadRoutes.length; i++) {
          var r = roadRoutes[i];
          if (r === self) continue;
          var half = (r.w || 6) / 2 - (pad === undefined ? 1.4 : pad);
          if (half <= 0.5) continue;
          var c = r.pts;
          for (var j = 1; j < c.length; j++) {
            var ax = c[j - 1][0], az = c[j - 1][1], bx = c[j][0], bz = c[j][1];
            var vx = bx - ax, vz = bz - az, len2 = vx * vx + vz * vz || 1;
            var t = clamp(((x - ax) * vx + (z - az) * vz) / len2, 0, 1);
            var dx = x - (ax + vx * t), dz = z - (az + vz * t);
            if (dx * dx + dz * dz <= half * half) return true;
          }
        }
        return false;
      }

      function put(x, z, rot, len, w, color) {
        marks.push({ x: x, z: z, rot: rot, len: len, w: w, color: color });
      }

      /* 차선 점선 — dash 간격으로 짧은 띠 */
      function dashed(route, offset, w, color, dashLen, gapLen) {
        var step = dashLen + gapLen;
        for (var s = 0; s + dashLen < route.len; s += step) {
          sample(route, s + dashLen / 2, lm);
          var x = lm.x - lm.tz * offset;
          var z = lm.z + lm.tx * offset;
          if (onOtherRoad(x, z, route)) continue;
          put(x, z, Math.atan2(-lm.tz, lm.tx), dashLen, w, color);
        }
      }

      /* 실선 — 폴리라인 구간(직선)마다 한 장 */
      function solid(route, offset, w, color) {
        var line = offsetLine(route.pts, offset);
        for (var i = 1; i < line.length; i++) {
          var ax = line[i - 1][0], az = line[i - 1][1];
          var bx = line[i][0], bz = line[i][1];
          var L = Math.hypot(bx - ax, bz - az);
          if (L < 0.5) continue;
          var mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (onOtherRoad(mx, mz, route, 2.2)) continue;
          put(mx, mz, Math.atan2(-(bz - az), bx - ax), L, w, color);
        }
      }

      roadRoutes.forEach(function (r) {
        var twoWay = !!TWO_WAY[r.name];
        var lanes = clamp(Math.floor((r.w - 4) / 3.3 / (twoWay ? 2 : 1)), 1, 4);
        // 중앙선 — 황색 복선(법규 표시). 모형 톤에 맞춰 채도를 낮춘 황색.
        if (twoWay) {
          solid(r, 0.16, 0.13, YELLOW);
          solid(r, -0.16, 0.13, YELLOW);
        }
        // 같은 방향 차선 점선
        for (var k = 1; k < lanes; k++) {
          dashed(r, 3.3 * k, 0.13, WHITE, 2.6, 6.4);
          if (twoWay) dashed(r, -3.3 * k, 0.13, WHITE, 2.6, 6.4);
        }
        // 가장자리 실선 — 연석 바로 안쪽
        var edge = r.w / 2 - 1.25;
        solid(r, edge, 0.11, WHITE);
        solid(r, -edge, 0.11, WHITE);
      });

      if (!marks.length) return;
      var geo = new T.BoxGeometry(1, 0.05, 1);
      var mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.0 });
      var mesh = new T.InstancedMesh(geo, mat, marks.length);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      var d = new T.Object3D(), col = new T.Color();
      for (var i = 0; i < marks.length; i++) {
        var m = marks[i];
        d.position.set(m.x, surfaceY(m.x, m.z) + 0.14, m.z);
        d.rotation.set(0, m.rot, 0);
        d.scale.set(m.len, 1, m.w);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        col.setHex(m.color);
        mesh.setColorAt(i, col);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      window.__laneMarks = marks.length;
    })();

    /* ── 차량 배치 ──────────────────────────────────── */
    var geoms = vehicleGeoms(T);
    var matVehicle = new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.84, metalness: 0.02
    });

    var fleets = {
      bus: { geo: geoms.bus, specs: [] },
      car: { geo: geoms.car, specs: [] },
      taxi: { geo: geoms.taxi, specs: [] },
      moto: { geo: geoms.moto, specs: [] }
    };

    function pickType(routeName) {
      var r = rnd();
      if (routeName === '불정로') return r < 0.34 ? 'bus' : r < 0.72 ? 'car' : r < 0.88 ? 'taxi' : 'moto';
      if (routeName === '성남대로') return r < 0.22 ? 'bus' : r < 0.76 ? 'car' : r < 0.9 ? 'taxi' : 'moto';
      if (routeName === '정자일로') return r < 0.12 ? 'bus' : r < 0.62 ? 'car' : r < 0.8 ? 'taxi' : 'moto';
      if (routeName === '분당수서로') return r < 0.3 ? 'bus' : r < 0.9 ? 'car' : 'moto';
      return r < 0.12 ? 'bus' : r < 0.6 ? 'car' : r < 0.75 ? 'taxi' : 'moto';
    }

    function baseSpeed(kind) {
      return kind === 'hwy' ? 15.5 : kind === 'main' ? 10.5 : 6.8;
    }

    roadRoutes.forEach(function (route) {
      var twoWay = !!TWO_WAY[route.name];
      var lanesPerDir = clamp(Math.floor((route.w - 4) / 3.3 / (twoWay ? 2 : 1)), 1, 4);
      var dirs = twoWay ? [1, -1] : [1];
      var totalLanes = lanesPerDir * dirs.length;
      var perLane = Math.max(1, Math.round((route.len / 75) / totalLanes));
      dirs.forEach(function (dir) {
        for (var lane = 0; lane < lanesPerDir; lane++) {
          var laneOffset = 1.65 + 3.3 * lane;
          var speed = baseSpeed(route.kind) * (0.82 + 0.34 * rnd()) * (0.9 + 0.1 * lane);
          for (var k = 0; k < perLane; k++) {
            var type = pickType(route.name);
            var slot = route.len / perLane;
            var s = k * slot + slot * (0.2 + 0.6 * rnd());
            fleets[type].specs.push({
              route: route, dir: dir, lane: lane, laneOffset: laneOffset,
              s: s, speed: speed * (type === 'moto' ? 1.16 : type === 'bus' ? 0.86 : 1)
            });
          }
        }
      });
    });

    var vehicleNodes = [];
    var meshOf = {};
    Object.keys(fleets).forEach(function (key) {
      var f = fleets[key];
      if (!f.specs.length) return;
      var mesh = new T.InstancedMesh(f.geo, matVehicle, f.specs.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      var c = new T.Color();
      f.specs.forEach(function (spec, i) {
        var hex = key === 'bus' ? BUS_COLORS[(i * 3 + 1) % BUS_COLORS.length]
          : key === 'taxi' ? TAXI_COLORS[i % TAXI_COLORS.length]
            : key === 'moto' ? MOTO_COLORS[i % MOTO_COLORS.length]
              : CAR_COLORS[(i * 5 + 2) % CAR_COLORS.length];
        c.setHex(hex);
        mesh.setColorAt(i, c);
        spec.mesh = mesh;
        spec.index = i;
        vehicleNodes.push(spec);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      meshOf[key] = mesh;
    });

    /* ── 보행자 경로 ─────────────────────────────────── */
    var pedRoutes = [];
    function addPedRoute(pts, weight, kind, opts) {
      if (!pts || pts.length < 2) return;
      var L = plen(pts);
      if (L < 12) return;
      pedRoutes.push({ pts: pts, len: L, cum: cumOf(pts), weight: weight * L,
                       kind: kind || 'walk', br: !!(opts && opts.br), speed: (opts && opts.speed) || 1.3 });
    }

    roadRoutes.forEach(function (r) {
      var boost = (r.name === '정자일로' || r.name === '불정로') ? 2.2 : 1;
      var off = Math.max(2.6, r.w / 2 - 1.1);
      addPedRoute(offsetLine(r.pts, off), boost, 'walk', { speed: 1.25 });
      addPedRoute(offsetLine(r.pts, -off), boost, 'walk', { speed: 1.25 });
    });
    lines.forEach(function (ln) {
      if (ln.k !== 'path' || !ln.c || ln.c.length < 2) return;
      var pts = ln.c;
      var crossing = (ln.ft || '').indexOf('crossing') >= 0;
      var river = pts.some(function (p) { return p[0] > 135; });
      addPedRoute(pts, crossing ? 1.8 : (river ? 2.6 : 0.8),
        river && (ln.w || 3) >= 3.4 ? 'cycle' : 'walk', { br: !!ln.br, speed: crossing ? 1.15 : 1.35 });
    });

    var PED_COUNT = 192;
    var pedTotalW = pedRoutes.reduce(function (a, r) { return a + r.weight; }, 0);
    var pedSpecs = [];
    function pickPedRoute() {
      var t = rnd() * pedTotalW;
      for (var i = 0; i < pedRoutes.length; i++) {
        t -= pedRoutes[i].weight;
        if (t <= 0) return pedRoutes[i];
      }
      return pedRoutes[pedRoutes.length - 1];
    }
    for (var pi = 0; pi < PED_COUNT; pi++) {
      var route = pickPedRoute();
      var rider = route.kind === 'cycle' && rnd() < 0.42;
      pedSpecs.push({
        route: route,
        s: rnd() * route.len,
        dir: rnd() < 0.5 ? 1 : -1,
        lat: (rnd() - 0.5) * 1.5,
        speed: rider ? 4.6 + rnd() * 1.6
          : route.kind === 'cycle' ? 2.8 + rnd() * 0.9
            : route.speed * (0.82 + 0.5 * rnd()),
        phase: rnd() * 6.28,
        scale: (rider ? 0.94 : 0.9) + rnd() * 0.22,
        coat: COAT_COLORS[Math.floor(rnd() * COAT_COLORS.length)],
        skin: SKIN[Math.floor(rnd() * SKIN.length)],
        rider: rider
      });
    }

    /* 탄천 둔치: 자전거·러너는 경로가 길어 균등 샘플링에 잘 안 잡히므로 따로 채운다 */
    var cycleRoutes = pedRoutes.filter(function (r) { return r.kind === 'cycle'; });
    var totalCycleLen = cycleRoutes.reduce(function (a, r) { return a + r.len; }, 0);
    function pickCycle() {
      var t = rnd() * totalCycleLen;
      for (var i = 0; i < cycleRoutes.length; i++) {
        t -= cycleRoutes[i].len;
        if (t <= 0) return cycleRoutes[i];
      }
      return cycleRoutes[0];
    }
    function cycleSpec(kind) {
      var r = pickCycle();
      return {
        route: r, s: rnd() * r.len, dir: rnd() < 0.5 ? 1 : -1,
        lat: (rnd() - 0.5) * 1.1, phase: rnd() * 6.28,
        speed: kind === 'rider' ? 4.4 + rnd() * 1.8 : 2.7 + rnd() * 1.0,
        scale: 0.94 + rnd() * 0.2,
        coat: COAT_COLORS[Math.floor(rnd() * COAT_COLORS.length)],
        skin: SKIN[Math.floor(rnd() * SKIN.length)],
        rider: kind === 'rider'
      };
    }
    for (var ci = 0; ci < 11 && cycleRoutes.length; ci++) pedSpecs.push(cycleSpec('rider'));
    for (var rj = 0; rj < 12 && cycleRoutes.length; rj++) pedSpecs.push(cycleSpec('runner'));

    /* 제자리에 모인 사람들: 그린팩토리·1784 입구, 버스 정류장 */
    var GROUPS = [
      { x: -166, z: -46, n: 7, r: 7, rot: 0 },      // 그린팩토리 북측 로비 앞
      { x: -95, z: 44, n: 6, r: 5, rot: 0 },        // 1784 동측 출입구
      { x: -150, z: -52.4, n: 5, r: 2.2, rot: 0 },  // 불정로 버스정류장
      { x: 200, z: 118, n: 3, r: 3, rot: 0 }        // 탄천 둔치 쉼터
    ];
    var standSpecs = [];
    GROUPS.forEach(function (g) {
      for (var i = 0; i < g.n; i++) {
        standSpecs.push({
          x: g.x + (rnd() - 0.5) * g.r, z: g.z + (rnd() - 0.5) * g.r * 0.7,
          heading: rnd() * Math.PI * 2, phase: rnd() * 6.28,
          scale: 0.92 + rnd() * 0.2,
          coat: COAT_COLORS[Math.floor(rnd() * COAT_COLORS.length)],
          skin: SKIN[Math.floor(rnd() * SKIN.length)]
        });
      }
    });

    /* 핀 피플: 어깨가 있는 살짝 굵은 실루엣(1.8 m) + 머리 */
    var coatGeo = (function () {
      var gb = new GB();
      gb.add(new T.CylinderGeometry(0.155, 0.27, 1.3, 9, 1), 0xffffff, M(T, 0, 0.76, 0));
      gb.add(new T.BoxGeometry(0.44, 0.24, 0.28), 0xffffff, M(T, 0, 1.3, 0));
      return gb.build(T);
    })();
    var headGeo = new T.SphereGeometry(0.225, 9, 7);
    headGeo.translate(0, 1.61, 0);
    var matPed = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });

    var allPeds = pedSpecs.length + standSpecs.length;
    var bodyMesh = new T.InstancedMesh(coatGeo, matPed, allPeds);
    var headMesh = new T.InstancedMesh(headGeo, matPed, allPeds);
    [bodyMesh, headMesh].forEach(function (m) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      scene.add(m);
    });

    var bikes = pedSpecs.filter(function (p) { return p.rider; });
    var bikeMesh = bikes.length ? new T.InstancedMesh(geoms.bike, matVehicle, bikes.length) : null;
    if (bikeMesh) {
      bikeMesh.castShadow = true;
      bikeMesh.receiveShadow = true;
      bikeMesh.frustumCulled = false;
      var bc = new T.Color();
      bikes.forEach(function (b, i) {
        b.bikeIndex = i;
        bc.setHex([0x8f4a3c, 0x37556b, 0x4c5a48, 0x6b6f75][i % 4]);
        bikeMesh.setColorAt(i, bc);
      });
      if (bikeMesh.instanceColor) bikeMesh.instanceColor.needsUpdate = true;
      scene.add(bikeMesh);
    }

    var pc = new T.Color();
    var peds = [];
    pedSpecs.forEach(function (p, i) {
      p.index = i;
      peds.push(p);
      pc.setHex(p.coat); bodyMesh.setColorAt(i, pc);
      pc.setHex(p.skin); headMesh.setColorAt(i, pc);
    });
    standSpecs.forEach(function (p, j) {
      var idx = pedSpecs.length + j;
      p.index = idx;
      p.standing = true;
      peds.push(p);
      pc.setHex(p.coat); bodyMesh.setColorAt(idx, pc);
      pc.setHex(p.skin); headMesh.setColorAt(idx, pc);
    });
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;

    /* ── 버스 정류장 쉘터(작은 모형) ────────────────── */
    (function shelter() {
      var gb = new GB();
      var POST = 0x6f7378, ROOF = 0xcfd2cf, GLASSY = 0x8fa2ab;
      gb.add(new T.BoxGeometry(4.4, 0.12, 1.5), 0xbfbdb4, M(T, 0, 0.08, 0));
      [-1.9, 1.9].forEach(function (x) {
        gb.add(new T.BoxGeometry(0.1, 2.5, 0.1), POST, M(T, x, 1.3, 0.55));
        gb.add(new T.BoxGeometry(0.1, 2.5, 0.1), POST, M(T, x, 1.3, -0.45));
      });
      gb.add(new T.BoxGeometry(4.4, 0.12, 1.5), ROOF, M(T, 0, 2.58, 0));
      gb.add(new T.BoxGeometry(4.2, 1.2, 0.08), GLASSY, M(T, 0, 1.9, 0.55));
      gb.add(new T.BoxGeometry(3.2, 0.1, 0.4), 0xa9a79e, M(T, 0, 0.62, -0.1));
      var m = new T.Mesh(gb.build(T), new T.MeshStandardMaterial({
        vertexColors: true, roughness: 0.9, metalness: 0.0
      }));
      m.position.set(-150, GROUND, -52.6);
      m.rotation.y = Math.PI;
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    })();

    /* ── 갱신 ───────────────────────────────────────── */
    var dummy = new T.Object3D();
    var target = new T.Vector3();
    var sampleOut = { x: 0, z: 0, tx: 1, tz: 0 };
    var t0 = 0;
    var playing = true;

    function placeVehicle(spec) {
      var r = spec.route;
      var s = spec.dir > 0 ? spec.s : r.len - spec.s;
      sample(r, s, sampleOut);
      var tx = sampleOut.tx * spec.dir, tz = sampleOut.tz * spec.dir;
      var rx = -tz, rz = tx;                       // 진행 방향 오른쪽
      var x = sampleOut.x + rx * spec.laneOffset;
      var z = sampleOut.z + rz * spec.laneOffset;
      var y = surfaceY(x, z);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, Math.atan2(-tz, tx), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      spec.mesh.setMatrixAt(spec.index, dummy.matrix);
      spec.x = x; spec.z = z; spec.y = y;
    }

    function placePed(spec, time) {
      var idx = spec.index;
      if (spec.standing) {
        var bob = Math.sin(time * 0.9 + spec.phase) * 0.012;
        dummy.position.set(spec.x, terrainY(spec.x, spec.z) + bob, spec.z);
        dummy.rotation.set(0, spec.heading, 0);
        dummy.scale.set(spec.scale, spec.scale, spec.scale);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(idx, dummy.matrix);
        headMesh.setMatrixAt(idx, dummy.matrix);
        return;
      }
      var route = spec.route;
      var s = ((spec.s % route.len) + route.len) % route.len;
      var pos = spec.dir > 0 ? s : route.len - s;
      sample(route, pos, sampleOut);
      var tx = sampleOut.tx * spec.dir, tz = sampleOut.tz * spec.dir;
      var rx = -tz, rz = tx;
      var x = sampleOut.x + rx * spec.lat;
      var z = sampleOut.z + rz * spec.lat;
      var y = pedSurface(x, z, route.br);
      var bob = Math.sin(time * (spec.rider ? 3.2 : 5.2) + spec.phase) * 0.02;
      dummy.position.set(x, y + bob, z);
      var lean = spec.rider ? 0.16 : 0;
      dummy.rotation.set(0, Math.atan2(-tz, tx), 0);
      dummy.scale.set(spec.scale, spec.scale, spec.scale);
      dummy.updateMatrix();
      if (spec.rider) {
        // 자전거 라이더는 조금 앞으로 숙인 자세
        dummy.rotation.set(0, Math.atan2(-tz, tx), lean);
        dummy.scale.set(spec.scale, spec.scale, spec.scale);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(idx, dummy.matrix);
        headMesh.setMatrixAt(idx, dummy.matrix);
        dummy.rotation.set(0, Math.atan2(-tz, tx), 0);
        dummy.updateMatrix();
        if (bikeMesh && spec.bikeIndex !== undefined) bikeMesh.setMatrixAt(spec.bikeIndex, dummy.matrix);
      } else {
        bodyMesh.setMatrixAt(idx, dummy.matrix);
        headMesh.setMatrixAt(idx, dummy.matrix);
      }
    }

    function refresh() {
      for (var i = 0; i < vehicleNodes.length; i++) placeVehicle(vehicleNodes[i]);
      Object.keys(meshOf).forEach(function (k) { meshOf[k].instanceMatrix.needsUpdate = true; });
      for (var j = 0; j < peds.length; j++) placePed(peds[j], t0);
      bodyMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
      if (bikeMesh) bikeMesh.instanceMatrix.needsUpdate = true;
    }

    function update(dt) {
      if (!playing) return;
      t0 += dt;
      for (var i = 0; i < vehicleNodes.length; i++) {
        var v = vehicleNodes[i];
        v.s += v.speed * dt;
        if (v.s > v.route.len) v.s -= v.route.len;
      }
      for (var j = 0; j < peds.length; j++) {
        var p = peds[j];
        if (p.standing) continue;
        p.s += p.speed * dt;
        if (p.s > p.route.len) p.s -= p.route.len;
      }
      refresh();
    }

    refresh();

    return {
      update: update,
      refresh: refresh,
      heightAt: surfaceY,
      setPlaying: function (b) { playing = !!b; },
      /* 검증용: 첫 차량의 현재 좌표(움직임 확인) */
      probe: function () {
        var v = vehicleNodes[0];
        return v ? [Math.round(v.x * 100) / 100, Math.round(v.z * 100) / 100] : null;
      },
      isPlaying: function () { return playing; },
      stats: {
        vehicles: vehicleNodes.length,
        fleets: Object.keys(meshOf).map(function (k) { return k + ':' + fleets[k].specs.length; }),
        peds: peds.length,
        standing: standSpecs.length,
        cyclists: bikes.length,
        routes: roadRoutes.map(function (r) { return r.name + '(' + Math.round(r.len) + 'm)'; })
      }
    };
  }

  return { create: create, offsetLine: offsetLine };
})();
