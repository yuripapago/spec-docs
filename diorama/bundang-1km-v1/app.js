/* 분당 정자동 테크 벨트 — 3D 인터랙티브 디오라마
   단일 장면, 외부 의존 없음 (three.js + OrbitControls는 vendor/ 로컬 파일) */
(function () {
  'use strict';

  var T = window.THREE;
  if (!T) { document.body.insertAdjacentHTML('beforeend', '<p style="color:#fff;padding:20px">three.js 로드 실패</p>'); return; }
  if (T.ColorManagement) T.ColorManagement.legacyMode = false;   // sRGB 색을 리니어로 변환해 채도를 유지

  /* ────────────────────────────── 유틸 ────────────────────────────── */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rnd = mulberry32(20261215);
  function rr(a, b) { return a + (b - a) * rnd(); }

  /* ─────────────────────────── 렌더러 · 카메라 ─────────────────────────── */
  var canvas = document.getElementById('scene');
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.LinearToneMapping;
  renderer.toneMappingExposure = 1.0;

  var scene = new T.Scene();
  scene.fog = new T.Fog(0x9fc0dd, 1250, 3400);

  var camera = new T.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 1, 7000);
  camera.position.set(492, 356, 584);

  var controls = new T.OrbitControls(camera, canvas);
  controls.target.set(4, 24, -120);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.7;
  controls.minDistance = 45;
  controls.maxDistance = 2600;
  controls.maxPolarAngle = Math.PI * 0.488;
  controls.screenSpacePanning = false;

  /* ───────────────────────────── 공용 재질 ───────────────────────────── */
  function std(color, rough, metal) {
    return new T.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.85 : rough, metalness: metal || 0 });
  }

  var concreteMat = std(0x8d9089, 0.92);
  var concreteDark = std(0x5d6265, 0.9);
  var roofMat = std(0x333a41, 0.95);
  var roofLight = std(0x5b6268, 0.85);
  var asphaltMat = std(0x24272c, 0.95);
  var sidewalkMat = std(0x9b9d96, 0.9);
  var plinthMat = std(0x868a83, 0.9);
  var pathMat = std(0xc0b39b, 0.95);
  var grassMat = std(0x5d9b52, 0.95);
  var waterBankMat = std(0x77906a, 0.95);
  var metalMat = std(0x9aa3ab, 0.4, 0.7);
  var greenLouverMat = new T.MeshStandardMaterial({ color: 0x2f8b52, roughness: 0.62, metalness: 0.15 });
  var glassMat = new T.MeshStandardMaterial({
    color: 0xa7c6dc, roughness: 0.12, metalness: 0.55,
    transparent: true, opacity: 0.55, side: T.DoubleSide
  });
  var snowMat = std(0xf3f7fb, 0.7);

  var nightMats = [];           // 야간에 발광하는 유리 재질들
  var snowCaps = [];            // 겨울에만 보이는 지붕 눈

  /* ─────────────────────────── 파사드 텍스처 ─────────────────────────── */
  var STYLES = {
    glass: { frame: '#2f3a45', glass: '#243039', winW: 3.2, winH: 3.9, litRatio: 0.34, metal: 0.55, rough: 0.3 },
    green: { frame: '#21372e', glass: '#204837', winW: 3.2, winH: 3.9, litRatio: 0.38, metal: 0.35, rough: 0.35 },
    metal: { frame: '#aeb5be', glass: '#26313b', winW: 2.6, winH: 3.6, litRatio: 0.32, metal: 0.65, rough: 0.34 },
    stone: { frame: '#b0a696', glass: '#303d47', winW: 3.6, winH: 3.9, litRatio: 0.3, metal: 0.15, rough: 0.62 },
    office: { frame: '#7d848c', glass: '#2c3944', winW: 3.0, winH: 3.7, litRatio: 0.3, metal: 0.35, rough: 0.45 },
    brick: { frame: '#967d69', glass: '#2a3841', winW: 3.0, winH: 3.6, litRatio: 0.28, metal: 0.1, rough: 0.8 }
  };

  var facadeCache = new Map();

  function facade(wMeters, hMeters, styleName) {
    var key = styleName + '|' + Math.round(wMeters) + 'x' + Math.round(hMeters);
    if (facadeCache.has(key)) return facadeCache.get(key);

    var st = STYLES[styleName] || STYLES.office;
    var cols = Math.max(2, Math.round(wMeters / st.winW));
    var rows = Math.max(2, Math.round(hMeters / st.winH));
    var px = clamp(Math.floor(440 / cols), 3, 11);
    var py = clamp(Math.floor(440 / rows), 4, 14);

    var cw = px, ch = py;
    var cvs = document.createElement('canvas');
    cvs.width = cols * cw;
    cvs.height = rows * ch;
    var g = cvs.getContext('2d');
    var ecvs = document.createElement('canvas');
    ecvs.width = cvs.width; ecvs.height = cvs.height;
    var ge = ecvs.getContext('2d');

    g.fillStyle = st.frame; g.fillRect(0, 0, cvs.width, cvs.height);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, ecvs.width, ecvs.height);

    var padX = Math.max(1, Math.round(cw * 0.10));
    var padY = Math.max(1, Math.round(ch * 0.14));

    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var wx = x * cw + padX, wy = y * ch + padY;
        var ww = cw - padX * 2, wh = ch - padY * 2;
        g.fillStyle = st.glass;
        g.fillRect(wx, wy, ww, wh);
        // 유리 반사 얼룩
        if (rnd() < 0.35) {
          g.fillStyle = 'rgba(180,205,225,0.10)';
          g.fillRect(wx, wy, ww, Math.max(1, wh * 0.35));
        }
        if (rnd() < st.litRatio) {
          ge.fillStyle = rnd() < 0.72 ? '#ffd7a2' : '#cfe4ff';
          ge.globalAlpha = 0.55 + rnd() * 0.45;
          ge.fillRect(wx, wy, ww, wh);
          ge.globalAlpha = 1;
        }
      }
    }

    var map = new T.CanvasTexture(cvs);
    map.encoding = T.sRGBEncoding;
    map.anisotropy = 4;
    var emap = new T.CanvasTexture(ecvs);
    emap.encoding = T.sRGBEncoding;
    emap.anisotropy = 4;

    var mat = new T.MeshStandardMaterial({
      map: map, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 0,
      roughness: st.rough, metalness: st.metal, color: 0xffffff
    });
    nightMats.push(mat);
    facadeCache.set(key, mat);
    return mat;
  }

  function buildingMats(w, d, h, style) {
    var front = facade(w, h, style);
    var side = facade(d, h, style);
    return [side, side, roofMat, roofMat, front, front];
  }

  function slab(x, y, z, w, h, d, mat, noShadow) {
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    if (!noShadow) { m.castShadow = true; m.receiveShadow = true; }
    else { m.receiveShadow = true; }
    return m;
  }

  function addSnow(parent, x, z, w, d, topY, thick) {
    var m = new T.Mesh(new T.BoxGeometry(w, thick || 2.4, d), snowMat);
    m.position.set(x, topY + (thick || 2.4) / 2, z);
    m.visible = false;
    m.userData.noSnowToggle = false;
    parent.add(m);
    snowCaps.push(m);
    return m;
  }

  /* ───────────────────────────── 하늘 · 별 · 해/달 ───────────────────────────── */
  var skyUniforms = {
    topColor: { value: new T.Color('#4a86c8') },
    bottomColor: { value: new T.Color('#bcd8f0') },
    sunColor: { value: new T.Color('#fff6e6') },
    sunDir: { value: new T.Vector3(0, 1, 0) },
    night: { value: 0 }
  };

  var skyMat = new T.ShaderMaterial({
    uniforms: skyUniforms,
    side: T.BackSide,
    depthWrite: false,
    vertexShader: [
      'varying vec3 vWorld;',
      'void main(){',
      '  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 topColor; uniform vec3 bottomColor; uniform vec3 sunColor;',
      'uniform vec3 sunDir; uniform float night;',
      'varying vec3 vWorld;',
      'void main(){',
      '  vec3 dir = normalize(vWorld);',
      '  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);',
      '  vec3 col = mix(bottomColor, topColor, pow(h, 0.9));',
      '  float d = max(dot(dir, normalize(sunDir)), 0.0);',
      '  col += sunColor * (pow(d, 240.0) * 0.8 + pow(d, 7.0) * 0.30 * (1.0 - night * 0.75));',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  var skyDome = new T.Mesh(new T.SphereGeometry(3800, 32, 20), skyMat);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // 별
  (function stars() {
    var n = 900, pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var u = rnd() * Math.PI * 2, v = Math.acos(rnd() * 0.92);
      var r = 3600;
      pos[i * 3] = Math.sin(v) * Math.cos(u) * r;
      pos[i * 3 + 1] = Math.cos(v) * r * 0.9 + 120;
      pos[i * 3 + 2] = Math.sin(v) * Math.sin(u) * r;
    }
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    var mat = new T.PointsMaterial({ color: 0xdfe9ff, size: 5, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    starField = new T.Points(geo, mat);
    starField.frustumCulled = false;
    scene.add(starField);
  })();
  var starField;

  var sunMesh = new T.Mesh(new T.SphereGeometry(58, 24, 16), new T.MeshBasicMaterial({ color: 0xfff2d0, fog: false }));
  sunMesh.frustumCulled = false;
  scene.add(sunMesh);
  var moonMesh = new T.Mesh(new T.SphereGeometry(34, 20, 14), new T.MeshBasicMaterial({ color: 0xe8eeff, fog: false }));
  moonMesh.frustumCulled = false;
  scene.add(moonMesh);

  var sunLight = new T.DirectionalLight(0xfff3dd, 1.1);
  sunLight.target.position.set(0, 0, -80);
  scene.add(sunLight);
  scene.add(sunLight.target);

  var hemi = new T.HemisphereLight(0xcfe0f2, 0x3c4438, 0.55);
  scene.add(hemi);
  var ambient = new T.AmbientLight(0xffffff, 0.12);
  scene.add(ambient);

  /* ───────────────────────────── 지형 · 도로 ───────────────────────────── */
  var groundY = 0;

  // 디오라마 받침대 (모형처럼 보이게)
  (function pedestal() {
    var ped = new T.Mesh(new T.BoxGeometry(1064, 34, 1064), std(0x1d2430, 0.95));
    ped.position.set(0, -17.4, 0);
    scene.add(ped);
    var rim = new T.Mesh(new T.BoxGeometry(1046, 4, 1046), std(0x2b3441, 0.9));
    rim.position.set(0, -2.4, 0);
    scene.add(rim);
  })();

  // 바닥(흙/잔디) — 탄천 회랑과 공원이 드러난다
  var base = new T.Mesh(new T.PlaneGeometry(1000, 1000), grassMat);
  base.rotation.x = -Math.PI / 2;
  base.position.y = groundY;
  base.receiveShadow = true;
  scene.add(base);

  function pad(x, z, w, d, mat, y) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, (y === undefined ? 0.06 : y), z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  var padMat = std(0x6f9457, 0.95);

  // 서측 · 동측 도시 블록 바닥 (계절에 따라 색이 바뀌는 조경 바탕)
  pad(-282, 0, 452, 1000, padMat, 0.05);
  pad(282, 0, 452, 1000, padMat, 0.05);

  // 강변 잔디
  pad(-42, 0, 36, 1000, waterBankMat, 0.09);
  pad(42, 0, 36, 1000, waterBankMat, 0.09);

  // 강변 산책로
  pad(-44, 0, 6.5, 1000, pathMat, 0.12);
  pad(44, 0, 6.5, 1000, pathMat, 0.12);

  // 탄천 물
  var waterUniforms = {
    uTime: { value: 0 },
    uDeep: { value: new T.Color('#2c5f74') },
    uShallow: { value: new T.Color('#5fa3b5') },
    uSky: { value: new T.Color('#bcd9ee') },
    uNight: { value: 0 }
  };
  var waterMat = new T.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: [
      'varying vec3 vWorld;',
      'void main(){',
      '  vWorld = (modelMatrix * vec4(position,1.0)).xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform float uNight;',
      'varying vec3 vWorld;',
      'float wave(vec2 p, float t){',
      '  return sin(p.x*0.05 + t*0.55) + sin(p.y*0.08 - t*0.4) + sin((p.x + p.y)*0.03 + t*0.24);',
      '}',
      'void main(){',
      '  float w = wave(vWorld.xz, uTime);',
      '  vec3 col = mix(uDeep, uShallow, 0.5 + 0.13*w);',
      '  float rip = sin(vWorld.z*0.045 - uTime*0.45 + sin(vWorld.x*0.035 + uTime*0.15)*1.4);',
      '  col += vec3(0.62, 0.82, 0.95) * smoothstep(0.55, 1.0, rip*0.5 + 0.5) * 0.09 * (0.3 + 0.7*(1.0 - uNight));',
      '  float sheen = smoothstep(0.4, 1.0, sin(vWorld.z*0.012 - uTime*0.2)*0.5 + 0.5);',
      '  col = mix(col, uSky, 0.08 + 0.10*sheen*(1.0 - uNight));',
      '  col *= (1.0 - 0.40*uNight);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  var water = new T.Mesh(new T.PlaneGeometry(48, 1000), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.32, 0);
  water.receiveShadow = false;
  scene.add(water);

  // 제방
  [-24.4, 24.4].forEach(function (x) {
    var m = slab(x, 0, 0, 2.6, 1.3, 1000, concreteDark, true);
    scene.add(m);
  });

  /* 도로 */
  var laneCanvas = (function () {
    var c = document.createElement('canvas');
    c.width = 64; c.height = 256;
    var g = c.getContext('2d');
    g.fillStyle = '#2c3037'; g.fillRect(0, 0, 64, 256);
    for (var i = 0; i < 220; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.015 + rnd() * 0.05) + ')';
      g.fillRect(rnd() * 64, rnd() * 256, 2, 2);
    }
    g.fillStyle = 'rgba(240,225,170,0.75)';
    g.fillRect(30, 12, 3, 62);
    g.fillStyle = 'rgba(235,240,250,0.5)';
    g.fillRect(2, 0, 1.5, 256);
    g.fillRect(60, 0, 1.5, 256);
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  })();

  function roadMesh(len, width, alongX) {
    var mat = new T.MeshStandardMaterial({ map: laneCanvas.clone(), roughness: 0.95 });
    mat.map.wrapS = mat.map.wrapT = T.RepeatWrapping;
    mat.map.repeat.set(1, len / 26);
    mat.map.needsUpdate = true;
    var m = new T.Mesh(new T.PlaneGeometry(width, len), mat);
    m.rotation.x = -Math.PI / 2;
    if (alongX) m.rotation.z = Math.PI / 2;
    m.position.y = 0.15;
    m.receiveShadow = true;
    return m;
  }

  var ROADS = [];

  function addRoad(axis, at, width, from, to, name) {
    var len = Math.abs(to - from), mid = (from + to) / 2;
    var m = roadMesh(len, width, axis === 'x');
    if (axis === 'z') m.position.set(at, 0.15, mid);
    else m.position.set(mid, 0.15, at);
    scene.add(m);
    // 인도
    var swMat = sidewalkMat;
    if (axis === 'z') {
      [at - width / 2 - 1.6, at + width / 2 + 1.6].forEach(function (sx) {
        pad(sx, mid, 3.2, len, swMat, 0.14);
      });
    } else {
      [at - width / 2 - 1.6, at + width / 2 + 1.6].forEach(function (sz) {
        pad(mid, sz, len, 3.2, swMat, 0.14);
      });
    }
    ROADS.push({ axis: axis, at: at, width: width, from: from, to: to, name: name });
    return m;
  }

  // 남북
  addRoad('z', -345, 30, -520, 520, '정자일로');
  addRoad('z', 395, 32, -520, 520, '분당수서로');
  addRoad('z', 118, 16, -520, 520, '탄천동로');
  // 동서
  addRoad('x', 95, 24, -520, 520, '불정로');
  addRoad('x', -300, 22, -520, 520, '정자역로');
  addRoad('x', 330, 18, -520, -62, '남측로(서)');
  addRoad('x', 330, 18, 62, 520, '남측로(동)');

  /* 교량 */
  function bridge(z, width, deckMat) {
    var deck = slab(0, 0.9, z, 168, 1.3, width, asphaltMat, true);
    scene.add(deck);
    var kerbMat = std(0xa3a59e, 0.85);
    [-1, 1].forEach(function (s) {
      scene.add(slab(0, 1.0, z + s * (width / 2 - 1.2), 168, 1.4, 2.6, kerbMat, true));
    });
    var railMat = std(0x9aa0a3, 0.6, 0.3);
    [-1, 1].forEach(function (s) {
      var r = slab(0, 2.4, z + s * (width / 2 - 0.5), 166, 1.0, 0.6, railMat, true);
      scene.add(r);
    });
    [-14, 14].forEach(function (px) {
      var pier = slab(px, -2.5, z, 5, 4.6, width - 6, concreteDark, true);
      scene.add(pier);
    });
  }
  bridge(95, 24);        // 불정교
  bridge(-300, 22);      // 정자교

  // 보행교
  (function pedBridge() {
    var deck = slab(0, 3.1, -90, 150, 1.1, 7, pathMat, true);
    scene.add(deck);
    var railMat = std(0xbfc4c6, 0.55, 0.4);
    [-1, 1].forEach(function (s) {
      scene.add(slab(0, 4.3, -90 + s * 3.1, 148, 1.2, 0.3, railMat, true));
    });
    [-30, 30].forEach(function (px) {
      scene.add(slab(px, -1.0, -90, 2.4, 3.6, 5, concreteDark, true));
    });
  })();

  /* ───────────────────────────── 가로수 · 조경 ───────────────────────────── */
  var treeList = [];
  function addTree(x, z, scale, kind) {
    treeList.push({ x: x, z: z, s: scale, kind: kind || 'street', r: rnd() });
  }

  function lineTrees(axis, at, offset, from, to, step, kind) {
    for (var p = from; p < to; p += step) {
      var jitter = rr(-2.2, 2.2);
      if (axis === 'z') addTree(at + offset + jitter, p + rr(-4, 4), rr(0.85, 1.3), kind);
      else addTree(p + rr(-4, 4), at + offset + jitter, rr(0.85, 1.3), kind);
    }
  }

  // 강변 가로수 (봄 벚꽃)
  [-1, 1].forEach(function (side) {
    for (var z = -480; z < 480; z += 13) {
      addTree(side * rr(29, 34), z + rr(-3, 3), rr(0.9, 1.35), 'bank');
      if (rnd() < 0.55) addTree(side * rr(50, 56), z + rr(-4, 4), rr(0.8, 1.2), 'park');
    }
  });

  // 도로변 가로수
  lineTrees('z', -345, -19, -500, 500, 26, 'street');
  lineTrees('z', -345, 19, -500, 500, 26, 'street');
  lineTrees('z', 395, -22, -500, 500, 28, 'street');
  lineTrees('z', 395, 22, -500, 500, 28, 'street');
  lineTrees('z', 118, -12, -460, 480, 30, 'street');
  lineTrees('x', 95, -17, -500, 500, 26, 'street');
  lineTrees('x', 95, 17, -500, 500, 26, 'street');
  lineTrees('x', -300, -16, -500, 500, 28, 'street');

  // 공원 수목 군락 (남단 · 정자역 뒤)
  function grove(cx, cz, rx, rz, count, kind) {
    for (var i = 0; i < count; i++) {
      var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
      addTree(cx + Math.cos(a) * rx * r, cz + Math.sin(a) * rz * r, rr(0.8, 1.35), kind);
    }
  }
  grove(-160, 400, 110, 70, 60, 'park');
  grove(150, 400, 90, 70, 45, 'park');
  grove(-470, 380, 40, 70, 22, 'park');
  grove(-210, -60, 26, 20, 10, 'park');
  grove(-122, 170, 34, 40, 26, 'park');
  grove(240, 118, 26, 30, 20, 'park');
  grove(-420, -122, 22, 24, 14, 'park');
  grove(-124, -176, 26, 26, 16, 'park');
  grove(338, 176, 22, 30, 16, 'park');

  // 인스턴싱
  var canopyGeo = new T.IcosahedronGeometry(1, 1);
  var canopyMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  var trunkGeo = new T.CylinderGeometry(0.32, 0.46, 1, 5);
  var trunkMat = std(0x5b4a3a, 0.95);

  var canopy = new T.InstancedMesh(canopyGeo, canopyMat, treeList.length);
  var trunks = new T.InstancedMesh(trunkGeo, trunkMat, treeList.length);
  canopy.instanceMatrix.setUsage(T.DynamicDrawUsage);
  (function buildTrees() {
    var dummy = new T.Object3D();
    for (var i = 0; i < treeList.length; i++) {
      var t = treeList[i];
      var crown = 3.5 * t.s;
      var h = 7.2 * t.s;
      dummy.position.set(t.x, h + crown * 0.6, t.z);
      dummy.scale.set(crown, crown * (t.kind === 'bank' ? 0.85 : 1.05), crown);
      dummy.rotation.y = t.r * 6.28;
      dummy.updateMatrix();
      canopy.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, h * 0.5, t.z);
      dummy.scale.set(0.9 * t.s, h, 0.9 * t.s);
      dummy.rotation.y = 0;
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      canopy.setColorAt(i, new T.Color(0x4e9048));
    }
    canopy.instanceMatrix.needsUpdate = true;
    trunks.instanceMatrix.needsUpdate = true;
    canopy.castShadow = false;
    canopy.receiveShadow = false;
    trunks.castShadow = false;
  })();
  scene.add(canopy);
  scene.add(trunks);

  /* ───────────────────────────── 가로등 ───────────────────────────── */
  var lampPositions = [];
  function lampLine(axis, at, offset, from, to, step) {
    for (var p = from; p < to; p += step) {
      if (axis === 'z') lampPositions.push([at + offset, p]);
      else lampPositions.push([p, at + offset]);
    }
  }
  lampLine('z', -345, -17, -480, 480, 55);
  lampLine('z', -345, 17, -480, 480, 55);
  lampLine('z', 395, -20, -480, 480, 55);
  lampLine('z', 395, 20, -480, 480, 55);
  lampLine('z', 118, -11, -420, 460, 70);
  lampLine('x', 95, -15, -480, 480, 55);
  lampLine('x', 95, 15, -480, 480, 55);
  lampLine('x', -300, -14, -480, 480, 60);

  var lampHeadMat = new T.MeshStandardMaterial({ color: 0x3a3f45, emissive: 0xffdca4, emissiveIntensity: 0, roughness: 0.6 });

  var lampPoles = new T.InstancedMesh(new T.BoxGeometry(0.42, 8.4, 0.42), std(0x4c525a, 0.8, 0.4), lampPositions.length);
  var lampHeads = new T.InstancedMesh(new T.BoxGeometry(2.2, 0.34, 0.9), lampHeadMat, lampPositions.length);
  (function buildLamps() {
    var dummy = new T.Object3D();
    for (var i = 0; i < lampPositions.length; i++) {
      var p = lampPositions[i];
      dummy.position.set(p[0], 4.2, p[1]);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPoles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p[0], 8.5, p[1]);
      dummy.updateMatrix();
      lampHeads.setMatrixAt(i, dummy.matrix);
    }
    lampPoles.instanceMatrix.needsUpdate = true;
    lampHeads.instanceMatrix.needsUpdate = true;
  })();
  scene.add(lampPoles);
  scene.add(lampHeads);

  // 가로등 글로우
  var glowTex = (function () {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,232,180,0.95)');
    grad.addColorStop(0.35, 'rgba(255,214,150,0.42)');
    grad.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  })();
  var glowPos = new Float32Array(lampPositions.length * 3);
  for (var gi = 0; gi < lampPositions.length; gi++) {
    glowPos[gi * 3] = lampPositions[gi][0];
    glowPos[gi * 3 + 1] = 8.6;
    glowPos[gi * 3 + 2] = lampPositions[gi][1];
  }
  var glowGeo = new T.BufferGeometry();
  glowGeo.setAttribute('position', new T.BufferAttribute(glowPos, 3));
  var glowMat = new T.PointsMaterial({
    map: glowTex, color: 0xffe0ad, size: 26, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false
  });
  var lampGlow = new T.Points(glowGeo, glowMat);
  scene.add(lampGlow);

  /* ───────────────────────────── 랜드마크 ───────────────────────────── */
  var landmarkMeshes = [];
  var LANDMARKS = {};
  var footprints = [];   // 건물별 접지 그림자 크기

  function register(id, group, info, labelY, ringR) {
    group.traverse(function (o) {
      if (o.isMesh && !o.userData.noPick) {
        o.userData.landmark = id;
        landmarkMeshes.push(o);
      }
    });
    LANDMARKS[id] = {
      id: id, group: group, info: info,
      labelY: labelY, ringR: ringR || 40, label: null, ring: null
    };
  }

  function makeLabelSprite(text, sub) {
    var c = document.createElement('canvas');
    c.width = 512; c.height = 140;
    var g = c.getContext('2d');
    var r = 26, w = 512, h = 140;
    g.beginPath();
    g.moveTo(r + 6, 8); g.lineTo(w - r - 6, 8);
    g.quadraticCurveTo(w - 6, 8, w - 6, r + 8);
    g.lineTo(w - 6, h - r - 8);
    g.quadraticCurveTo(w - 6, h - 8, w - r - 6, h - 8);
    g.lineTo(r + 6, h - 8);
    g.quadraticCurveTo(6, h - 8, 6, h - r - 8);
    g.lineTo(6, r + 8);
    g.quadraticCurveTo(6, 8, r + 6, 8);
    g.closePath();
    g.fillStyle = 'rgba(8,13,22,0.74)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(160,225,200,0.55)';
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#eef6ff';
    g.font = '600 52px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
    g.fillText(text, w / 2, sub ? 68 : 84);
    if (sub) {
      g.fillStyle = 'rgba(210,228,244,0.62)';
      g.font = '400 31px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
      g.fillText(sub, w / 2, 110);
    }
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false });
    var sp = new T.Sprite(mat);
    sp.scale.set(80, 21.9, 1);
    sp.renderOrder = 20;
    sp.frustumCulled = false;
    sp.userData.isLabel = true;
    return sp;
  }

  /* ── 1. 네이버 그린팩토리 ── */
  (function greenFactory() {
    var X = -280, Z = 10, W = 66, D = 50, H = 128;
    var g = new T.Group();
    g.position.set(X, 0, Z);
    scene.add(g);

    // 광장 · 저층부
    g.add(slab(0, 0, 6, W + 30, 1.0, D + 34, plinthMat, true));
    g.add(slab(0, 0.5, 0, W + 10, 6, D + 10, concreteMat));

    var main = new T.Mesh(new T.BoxGeometry(W, H, D), buildingMats(W, D, H, 'green'));
    main.position.set(0, 6 + H / 2, 0);
    main.castShadow = true; main.receiveShadow = true;
    g.add(main);

    // 초록 수직 루버
    var finGeoW = new T.BoxGeometry(0.5, H - 6, 0.45);
    var finGeoD = new T.BoxGeometry(0.45, H - 6, 0.5);
    var finsZ = [], finsX = [];
    for (var x = -W / 2 + 2; x <= W / 2 - 1; x += 2.6) finsZ.push(x);
    for (var z2 = -D / 2 + 2; z2 <= D / 2 - 1; z2 += 2.6) finsX.push(z2);

    var countF = finsZ.length * 2;
    var finMesh = new T.InstancedMesh(finGeoW, greenLouverMat, countF);
    var dummy = new T.Object3D();
    var idx = 0;
    finsZ.forEach(function (fx) {
      [1, -1].forEach(function (s) {
        dummy.position.set(fx, 6 + (H - 6) / 2, s * (D / 2 + 0.3));
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
        dummy.updateMatrix(); finMesh.setMatrixAt(idx++, dummy.matrix);
      });
    });
    var finMeshX = new T.InstancedMesh(finGeoD, greenLouverMat, finsX.length * 2);
    var ix = 0;
    finsX.forEach(function (fz) {
      [1, -1].forEach(function (s) {
        dummy.position.set(s * (W / 2 + 0.3), 6 + (H - 6) / 2, fz);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
        dummy.updateMatrix(); finMeshX.setMatrixAt(ix++, dummy.matrix);
      });
    });
    finMesh.castShadow = true; finMeshX.castShadow = true;
    g.add(finMesh);
    g.add(finMeshX);

    // 옥상
    var topY = 6 + H;
    g.add(slab(0, topY, 0, W - 4, 1.2, D - 4, roofLight, true));
    g.add(slab(-6, topY + 1.2, -4, 24, 7.5, 16, concreteDark));
    g.add(slab(16, topY + 1.2, 8, 12, 4.5, 10, concreteDark));
    // 옥상 정원
    var roofGarden = new T.Mesh(new T.PlaneGeometry(W - 14, D - 20), grassMat);
    roofGarden.rotation.x = -Math.PI / 2;
    roofGarden.position.set(2, topY + 1.35, -2);
    g.add(roofGarden);
    // 난간
    var rail = std(0xbcc3c7, 0.5, 0.5);
    g.add(slab(0, topY + 1.2, -D / 2 + 1.2, W - 6, 0.5, 0.5, rail, true));
    g.add(slab(0, topY + 1.2, D / 2 - 1.2, W - 6, 0.5, 0.5, rail, true));
    // 안테나
    g.add(slab(10, topY + 8.5, -6, 0.5, 12, 0.5, metalMat, true));
    addSnow(g, 0, 0, W - 8, D - 8, topY + 1.2);

    register('greenfactory', g, {
      kicker: 'NAVER 본사',
      name: '네이버 그린팩토리',
      meta: ['불정로 6', '지상 28층 · 지하 7층', '높이 135.3 m', '2010년 준공'],
      desc: '사옥 전체를 감싸는 초록색 세로 루버가 시그니처. 사무 공간은 유리 커튼월로 열려 있고, 옥상에는 정원과 설비동이 올라가 있습니다. 야경에서는 층별 창문 불빛이 격자로 드러납니다.'
    }, topY + 24, 52);
    footprints.push([X, Z, W + 26, D + 34]);
  })();

  /* ── 2. 네이버 1784 ── */
  (function naver1784() {
    var X = -284, Z = -150, W = 58, D = 44, H = 128;
    var g = new T.Group();
    g.position.set(X, 0, Z);
    scene.add(g);

    g.add(slab(0, 0, 0, W + 22, 1.0, D + 24, plinthMat, true));
    g.add(slab(0, 0.6, 0, W + 8, 5, D + 8, concreteMat));

    var main = new T.Mesh(new T.BoxGeometry(W, H, D), buildingMats(W, D, H, 'metal'));
    main.position.set(0, 5 + H / 2, 0);
    main.castShadow = true; main.receiveShadow = true;
    g.add(main);

    // 메탈 그리드 강조 프레임
    var frameMat = std(0xd7dbe0, 0.35, 0.75);
    for (var fy = 18; fy < H + 5; fy += 21) {
      g.add(slab(0, 5 + fy, D / 2 + 0.35, W, 0.5, 0.7, frameMat, true));
      g.add(slab(0, 5 + fy, -D / 2 - 0.35, W, 0.5, 0.7, frameMat, true));
    }

    var topY = 5 + H;
    g.add(slab(0, topY, 0, W - 3, 1.4, D - 3, roofLight, true));
    g.add(slab(-8, topY + 1.4, 0, 20, 6, 14, concreteDark));
    g.add(slab(14, topY + 1.4, 6, 12, 4, 10, concreteDark));
    addSnow(g, 0, 0, W - 6, D - 6, topY + 1.4);

    register('naver1784', g, {
      kicker: 'NAVER 제2사옥',
      name: '네이버 1784',
      meta: ['정자일로 95', '지상 28층 · 지하 8층', '높이 135.1 m', '2021년 사용승인'],
      desc: '그린팩토리 바로 북쪽의 실버 메탈 그리드 파사드 사옥. 로봇이 층을 오가도록 설계한 「테크 컨버전스 빌딩」으로, 기둥 없는 넓은 평면과 높은 층고가 특징입니다.'
    }, topY + 22, 46);
    footprints.push([X, Z, W + 22, D + 24]);
  })();

  /* ── 3. 분당두산타워 ── */
  (function doosan() {
    var X = -268, Z = -400, TW = 38, TD = 34, TH = 130, GAP = 30;
    var g = new T.Group();
    g.position.set(X, 0, Z);
    scene.add(g);

    g.add(slab(0, 0, 0, 118, 1.2, 62, plinthMat, true));
    g.add(slab(0, 0.8, 0, 104, 6, 52, concreteMat));

    [-1, 1].forEach(function (s) {
      var cx = s * (TW + GAP) / 2;
      var tower = new T.Mesh(new T.BoxGeometry(TW, TH, TD), buildingMats(TW, TD, TH, 'stone'));
      tower.position.set(cx, 6 + TH / 2, 0);
      tower.castShadow = true; tower.receiveShadow = true;
      g.add(tower);
      // 석재 수직 루버
      var finMat = std(0xd6cfc2, 0.75, 0.1);
      for (var fx = -TW / 2 + 3; fx < TW / 2 - 1; fx += 6) {
        [1, -1].forEach(function (fz) {
          g.add(slab(cx + fx, 8, fz * (TD / 2 + 0.5), 1.6, TH - 4, 0.8, finMat, true));
        });
      }
      addSnow(g, cx, 0, TW - 3, TD - 3, 6 + TH);
    });

    // 스카이브릿지 (상부 4개 층)
    var bridgeMesh = new T.Mesh(new T.BoxGeometry(GAP + 4, 30, TD - 2), buildingMats(GAP + 4, TD - 2, 30, 'glass'));
    bridgeMesh.position.set(0, 6 + TH - 15, 0);
    bridgeMesh.castShadow = true;
    g.add(bridgeMesh);
    var skyRail = std(0xcfd5da, 0.4, 0.6);
    g.add(slab(0, 6 + TH + 0.4, 0, GAP + 6, 1.0, TD, skyRail, true));

    register('doosan', g, {
      kicker: '두산그룹 신사옥',
      name: '분당두산타워',
      meta: ['정자일로 155', '지상 27층 · 지하 7층', '높이 130 m', '2021년 개장'],
      desc: '정자일로 북단의 두 개 타워와 상부 4개 층을 잇는 100 m 스카이브릿지. 석재 루버가 바람개비(Pinwheel) 패턴을 만들고, 브릿지 안쪽에는 대형 아트리움이 들어 있습니다.'
    }, 6 + TH + 22, 62);
    footprints.push([X, Z, 118, 62]);
  })();

  /* ── 4. HD현대 글로벌R&D센터 (GRC) ── */
  (function grc() {
    var X = 300, Z = -250, H = 84;
    var g = new T.Group();
    g.position.set(X, 0, Z);
    scene.add(g);

    g.add(slab(0, 0, 0, 138, 1.2, 116, plinthMat, true));

    // 중정형 4개 윙
    var wings = [
      { x: 0, z: -37, w: 120, d: 26 },
      { x: 0, z: 35, w: 120, d: 30 },
      { x: -48, z: 0, w: 24, d: 48 },
      { x: 48, z: 0, w: 24, d: 48 }
    ];
    wings.forEach(function (w) {
      var m = new T.Mesh(new T.BoxGeometry(w.w, H, w.d), buildingMats(w.w, w.d, H, 'office'));
      m.position.set(w.x, 3 + H / 2, w.z);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
      g.add(slab(w.x, 3 + H, w.z, w.w - 2, 1.0, w.d - 2, roofLight, true));
      addSnow(g, w.x, w.z, w.w - 4, w.d - 4, 3 + H + 1.0);
    });

    // 중정 유리 아트리움 +정원
    var atrium = new T.Mesh(new T.BoxGeometry(52, 20, 30), glassMat);
    atrium.position.set(0, 3 + 10, -4);
    g.add(atrium);
    var court = new T.Mesh(new T.PlaneGeometry(68, 40), grassMat);
    court.rotation.x = -Math.PI / 2;
    court.position.set(0, 3.2, -2);
    g.add(court);

    register('grc', g, {
      kicker: 'HD현대 기술경영 컨트롤타워',
      name: 'HD현대 글로벌R&D센터',
      meta: ['분당수서로 477', '지상 20층 · 지하 5층', '연면적 5만 3천평', '2022년 완공'],
      desc: '네 개의 윙이 중정을 감싸는 큐브형 사옥. 17개 계열사 5천여 명이 근무하고, 6~7층은 시험실, 8~19층은 연구·사무 공간입니다. 중정에는 유리 아트리움과 녹지가 들어가 있습니다.'
    }, 3 + H + 14, 74);
    footprints.push([X, Z, 138, 116]);
  })();

  /* ── 5. 한국잡월드 ── */
  (function jobworld() {
    var X = 310, Z = -420, R = 56, H = 42;
    var g = new T.Group();
    g.position.set(X, 0, Z);
    scene.add(g);

    g.add(slab(0, 0, 0, 190, 1.1, 150, plinthMat, true));

    // 유선형 원형 매스
    var massGeo = new T.CylinderGeometry(R, R * 1.04, H, 56, 1, false);
    var mass = new T.Mesh(massGeo, buildingMats(R * 2, R * 2 * 0.9, H, 'metal'));
    mass.scale.set(1, 1, 0.88);
    mass.position.set(0, 3 + H / 2, 0);
    mass.castShadow = true; mass.receiveShadow = true;
    g.add(mass);

    // 글래스 리본 (곡면 띠)
    var ribbon = new T.Mesh(new T.CylinderGeometry(R * 1.01, R * 1.01, 8, 56, 1, true), glassMat);
    ribbon.scale.set(1, 1, 0.88);
    ribbon.position.set(0, 3 + H * 0.62, 0);
    g.add(ribbon);
    var ribbon2 = new T.Mesh(new T.CylinderGeometry(R * 1.01, R * 1.01, 6, 56, 1, true), glassMat);
    ribbon2.scale.set(1, 1, 0.88);
    ribbon2.position.set(0, 3 + 6, 0);
    g.add(ribbon2);

    // 지붕 — 살짝 솟은 곡면
    var cap = new T.Mesh(new T.CylinderGeometry(R * 0.62, R * 1.0, 5.2, 56), roofLight);
    cap.scale.set(1, 1, 0.88);
    cap.position.set(0, 3 + H + 2.6, 0);
    g.add(cap);
    var roofRing = new T.Mesh(new T.CylinderGeometry(R * 1.03, R * 1.03, 1.1, 56), std(0xdfe3e6, 0.6));
    roofRing.scale.set(1, 1, 0.88);
    roofRing.position.set(0, 3 + H + 0.4, 0);
    g.add(roofRing);
    addSnow(g, 0, 0, R * 1.5, R * 1.3, 3 + H + 5.0);

    // 남측 유리 로비
    var lobby = new T.Mesh(new T.BoxGeometry(52, 14, 20), glassMat);
    lobby.position.set(0, 3 + 7, 46);
    lobby.castShadow = true;
    g.add(lobby);
    g.add(slab(0, 3 + 14, 46, 56, 1.4, 24, roofLight, true));

    // 숙련기술체험관 (낮은 별관)
    var annex = new T.Mesh(new T.BoxGeometry(44, 16, 30), buildingMats(44, 30, 16, 'metal'));
    annex.position.set(78, 3 + 8, 18);
    annex.castShadow = true; annex.receiveShadow = true;
    g.add(annex);
    addSnow(g, 78, 18, 42, 28, 3 + 16);

    register('jobworld', g, {
      kicker: '직업체험관',
      name: '한국잡월드',
      meta: ['분당수서로 501', '지상 5층 · 지하 1층', '최고 높이 47.1 m', '2011년 개관'],
      desc: 'GRC 북쪽의 곡면 매스 직업체험관. 본관은 어린이·청소년·진로설계관으로 나뉘고, 옆의 숙련기술체험관은 전통·첨단 기술 체험 공간입니다. 넓은 대지에 조경과 광장이 펼쳐집니다.'
    }, 3 + H + 92, 66);
    footprints.push([X, Z, R * 1.75, R * 1.6]);
  })();

  /* ── 6. 정자역 ── */
  (function station() {
    var X = -150, Z = -355;
    var g = new T.Group();
    g.position.set(X, 0, Z);
    scene.add(g);

    g.add(slab(0, 0, 0, 116, 1.0, 74, plinthMat, true));
    var hall = new T.Mesh(new T.BoxGeometry(84, 11, 26), buildingMats(84, 26, 11, 'metal'));
    hall.position.set(0, 5.5, 0);
    hall.castShadow = true; hall.receiveShadow = true;
    g.add(hall);

    // 곡면 캐노피 (얇은 판을 살짝 꺾어 아치 느낌)
    var canopyMat = std(0xdfe4e8, 0.45, 0.35);
    g.add(slab(0, 11.2, -14, 90, 0.9, 12, canopyMat, true));
    var c1 = slab(0, 12.0, -6, 90, 0.8, 10, canopyMat, true);
    c1.rotation.x = -0.22; g.add(c1);
    var c2 = slab(0, 12.0, 6, 90, 0.8, 10, canopyMat, true);
    c2.rotation.x = 0.22; g.add(c2);
    g.add(slab(0, 11.2, 14, 90, 0.9, 12, canopyMat, true));

    // 출입구
    [-26, 26].forEach(function (px) {
      g.add(slab(px, 1, 20, 18, 5, 10, concreteMat));
      g.add(slab(px, 6, 20, 19, 0.8, 11, roofLight, true));
    });

    // 승강장 캐노피(지하역 표시)
    g.add(slab(0, 0.9, 48, 64, 0.6, 10, metalMat, true));

    register('station', g, {
      kicker: '환승역',
      name: '정자역',
      meta: ['신분당선 · 수인분당선', '정자일로 지하', '환승 통로'],
      desc: '두 노선이 만나는 환승역. 역 위로는 버스 정류장과 광장이 있고, 탄천 방향으로 보행로가 이어집니다. 디오라마에서는 역 광장과 캐노피만 지상에 드러납니다.'
    }, 26, 46);
    footprints.push([X, Z, 116, 74]);
  })();

  /* ── 도심 필러 빌딩 ── */
  var fillers = [
    [-432, -430, 44, 36, 38, 'office'], [-432, -310, 36, 30, 26, 'glass'],
    [-434, -190, 50, 32, 44, 'stone'], [-432, -60, 42, 36, 30, 'office'],
    [-430, 70, 38, 28, 48, 'glass'], [-434, 190, 46, 34, 32, 'office'],
    [-430, 300, 40, 30, 24, 'brick'], [-432, 420, 48, 36, 40, 'stone'],
    [-200, 210, 40, 32, 34, 'office'], [-260, 300, 34, 28, 26, 'glass'],
    [-196, 420, 46, 36, 44, 'office'], [-262, 130, 30, 26, 22, 'brick'],
    [-190, -230, 34, 30, 30, 'office'], [-250, -330, 30, 26, 24, 'glass'],
    [180, 60, 44, 34, 36, 'office'], [268, 30, 34, 30, 28, 'glass'],
    [172, 190, 40, 32, 42, 'stone'], [266, 200, 30, 26, 24, 'office'],
    [188, 290, 44, 36, 30, 'office'], [282, 280, 34, 30, 46, 'glass'],
    [200, 420, 46, 38, 34, 'office'], [286, 440, 32, 28, 22, 'brick'],
    [170, -110, 36, 30, 26, 'office'],
    [452, -420, 42, 34, 30, 'glass'], [452, -350, 38, 30, 24, 'office'],
    [452, -170, 46, 36, 38, 'stone'], [452, -40, 40, 32, 26, 'office'],
    [450, 60, 38, 30, 30, 'glass'], [452, 210, 46, 34, 34, 'office'],
    [450, 380, 40, 30, 22, 'brick'], [452, 440, 44, 36, 28, 'office'],
    [-100, -430, 36, 30, 28, 'office'], [150, -455, 42, 34, 32, 'glass'],
    [186, -450, 34, 30, 24, 'office']
  ];

  fillers.forEach(function (f) {
    var x = f[0], z = f[1], w = f[2], d = f[3], h = f[4], style = f[5];
    var g = new T.Group();
    g.position.set(x, 0, z);
    g.add(slab(0, 0, 0, w + 10, 0.8, d + 10, concreteMat, true));
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), buildingMats(w, d, h, style));
    m.position.set(0, 2 + h / 2, 0);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    g.add(slab(0, 2 + h, 0, w - 2, 0.9, d - 2, roofLight, true));
    if (rnd() < 0.7) g.add(slab(rr(-6, 6), 2 + h + 0.9, rr(-5, 5), Math.min(14, w * 0.35), 3.4, Math.min(12, d * 0.35), concreteDark));
    addSnow(g, 0, 0, w - 2, d - 2, 2 + h + 0.9);
    scene.add(g);
    footprints.push([x, z, w + 16, d + 16]);
  });

  /* ──────── 부드러운 접지 그림자 (건물 아래 명암) ──────── */
  (function contactShadows() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var g2 = c.getContext('2d');
    var grad = g2.createRadialGradient(64, 64, 6, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.32)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 128, 128);
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    var mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85 });
    var mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, footprints.length);
    var dummy2 = new T.Object3D();
    for (var i = 0; i < footprints.length; i++) {
      var f = footprints[i];
      dummy2.position.set(f[0], 0.18, f[1]);
      dummy2.rotation.set(-Math.PI / 2, 0, 0);
      dummy2.scale.set(f[2], f[3], 1);
      dummy2.updateMatrix();
      mesh.setMatrixAt(i, dummy2.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 1;
    scene.add(mesh);
  })();

  /* ───────────────────────────── 자동차 ───────────────────────────── */
  var routes = [
    { x: -352, z: -560, dx: 0, dz: 1, len: 1120, dir: 'south' },  // 정자일로 남행
    { x: -338, z: 560, dx: 0, dz: -1, len: 1120, dir: 'north' },  // 정자일로 북행
    { x: 402, z: 560, dx: 0, dz: -1, len: 1120, dir: 'north' },   // 분당수서로 북행
    { x: 388, z: -560, dx: 0, dz: 1, len: 1120, dir: 'south' },   // 분당수서로 남행
    { x: 126, z: -540, dx: 0, dz: 1, len: 1080, dir: 'south' },   // 탄천동로 남행
    { x: 110, z: 540, dx: 0, dz: -1, len: 1080, dir: 'north' },   // 탄천동로 북행
    { x: -560, z: 101, dx: 1, dz: 0, len: 1120, dir: 'east' },    // 불정로 동행
    { x: 560, z: 89, dx: -1, dz: 0, len: 1120, dir: 'west' },     // 불정로 서행
    { x: -560, z: -294, dx: 1, dz: 0, len: 1120, dir: 'east' },   // 정자역로 동행
    { x: 560, z: -306, dx: -1, dz: 0, len: 1120, dir: 'west' }    // 정자역로 서행
  ];

  var carColors = [0xe8e8ea, 0xdfe3e8, 0x8d949c, 0x2a2f36, 0x1d3a6b, 0x9c2b2b, 0xf0f2f4, 0x3f6f4a];
  var vehicles = [];

  routes.forEach(function (r) {
    var n = r.dir === 'east' || r.dir === 'west' ? 4 : 5;
    for (var i = 0; i < n; i++) {
      var isBus = rnd() < 0.12;
      vehicles.push({
        route: r,
        dist: rr(0, r.len),
        speed: isBus ? rr(7, 10) : rr(11, 18),
        len: isBus ? 11.5 : 4.6,
        wid: isBus ? 2.6 : 1.9,
        hgt: isBus ? 3.1 : 1.45,
        bus: isBus,
        color: isBus ? 0x2b6f9e : carColors[Math.floor(rnd() * carColors.length)]
      });
    }
  });

  var carBodyGeo = new T.BoxGeometry(1, 1, 1);
  var carBodyMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.35 });
  var carBody = new T.InstancedMesh(carBodyGeo, carBodyMat, vehicles.length);
  var carCabinMat = new T.MeshStandardMaterial({ color: 0x1b232c, roughness: 0.25, metalness: 0.5 });
  var carCabin = new T.InstancedMesh(carBodyGeo, carCabinMat, vehicles.length);
  var headMat = new T.MeshStandardMaterial({ color: 0x3a3a30, emissive: 0xfff0c8, emissiveIntensity: 0, roughness: 0.4 });
  var carHeads = new T.InstancedMesh(carBodyGeo, headMat, vehicles.length);
  var tailMat = new T.MeshStandardMaterial({ color: 0x3a1e1e, emissive: 0xff4a3a, emissiveIntensity: 0, roughness: 0.4 });
  var carTails = new T.InstancedMesh(carBodyGeo, tailMat, vehicles.length);
  carBody.instanceMatrix.setUsage(T.DynamicDrawUsage);
  carCabin.instanceMatrix.setUsage(T.DynamicDrawUsage);
  carHeads.instanceMatrix.setUsage(T.DynamicDrawUsage);
  carTails.instanceMatrix.setUsage(T.DynamicDrawUsage);
  carBody.castShadow = true;

  vehicles.forEach(function (v, i) {
    carBody.setColorAt(i, new T.Color(v.color));
  });

  (function addVehicles() {
    scene.add(carBody);
    scene.add(carCabin);
    scene.add(carHeads);
    scene.add(carTails);
  })();

  var carDummy = new T.Object3D();
  function updateVehicles(dt) {
    for (var i = 0; i < vehicles.length; i++) {
      var v = vehicles[i];
      var r = v.route;
      v.dist += v.speed * dt;
      if (v.dist > r.len) v.dist -= r.len;
      var px = r.x + r.dx * v.dist;
      var pz = r.z + r.dz * v.dist;
      var ang = Math.atan2(r.dx, r.dz);

      carDummy.position.set(px, 0.2 + v.hgt * 0.35, pz);      carDummy.rotation.set(0, ang, 0);
      carDummy.scale.set(v.wid, v.hgt * 0.65, v.len);
      carDummy.updateMatrix();
      carBody.setMatrixAt(i, carDummy.matrix);

      carDummy.position.set(px, 0.42 + v.hgt * 0.78, pz);
      carDummy.scale.set(v.wid * 0.86, v.hgt * 0.5, v.bus ? v.len * 0.9 : v.len * 0.52);
      carDummy.updateMatrix();
      carCabin.setMatrixAt(i, carDummy.matrix);

      var fx = px + Math.sin(ang) * (v.len * 0.5), fz = pz + Math.cos(ang) * (v.len * 0.5);
      carDummy.position.set(fx, 0.72, fz);
      carDummy.scale.set(v.wid * 0.82, 0.22, 0.12);
      carDummy.updateMatrix();
      carHeads.setMatrixAt(i, carDummy.matrix);

      var bx = px - Math.sin(ang) * (v.len * 0.5), bz = pz - Math.cos(ang) * (v.len * 0.5);
      carDummy.position.set(bx, 0.72, bz);
      carDummy.scale.set(v.wid * 0.82, 0.2, 0.12);
      carDummy.updateMatrix();
      carTails.setMatrixAt(i, carDummy.matrix);
    }
    carBody.instanceMatrix.needsUpdate = true;
    carCabin.instanceMatrix.needsUpdate = true;
    carHeads.instanceMatrix.needsUpdate = true;
    carTails.instanceMatrix.needsUpdate = true;
  }

  /* ───────────────────────────── 라벨 · 선택 링 ───────────────────────────── */
  var labelList = [];
  Object.keys(LANDMARKS).forEach(function (id) {
    var lm = LANDMARKS[id];
    var sp = makeLabelSprite(lm.info.name, lm.info.meta[0]);
    sp.position.set(lm.group.position.x, lm.labelY, lm.group.position.z);
    scene.add(sp);
    lm.label = sp;
    labelList.push(sp);

    var ring = new T.Mesh(
      new T.RingGeometry(lm.ringR * 0.93, lm.ringR, 64),
      new T.MeshBasicMaterial({ color: 0x62e3b4, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(lm.group.position.x, 0.5, lm.group.position.z);
    ring.visible = false;
    scene.add(ring);
    lm.ring = ring;
  });

  /* ───────────────────────────── 계절 ───────────────────────────── */
  var SEASONS = {
    spring: {
      label: '봄', grass: '#7fae63', bank: '#87b46b', pad: '#93a97b', water: ['#356d84', '#78b4c2'],
      trees: { bank: ['#f7b4c9', '#f29ab6', '#f9c9d8', '#d9d69a'], park: ['#8fc46c', '#a7d47c', '#78b25c'], street: ['#95c96f', '#b0d67f', '#7fb95c'] }
    },
    summer: {
      label: '여름', grass: '#5d9b52', bank: '#639f56', pad: '#7c9868', water: ['#2c5f74', '#5fa3b5'],
      trees: { bank: ['#3f7f3c', '#4e9048', '#2f6b32'], park: ['#3c7a39', '#4b8b43', '#2e6630'], street: ['#417f3d', '#528f49', '#356e33'] }
    },
    autumn: {
      label: '가을', grass: '#9c9155', bank: '#a89a5b', pad: '#9c9470', water: ['#325f72', '#6d9fae'],
      trees: { bank: ['#d98a2b', '#c9592b', '#e3b83c'], park: ['#c97928', '#d8a531', '#a85a26'], street: ['#cf8a2c', '#b8632a', '#dda63a'] }
    },
    winter: {
      label: '겨울', grass: '#e3eaf0', bank: '#dde5ec', pad: '#dfe6ec', water: ['#4a6f83', '#8aa9b7'],
      trees: { bank: ['#c3ccd0', '#e2e9ec', '#aeb8bc'], park: ['#bcc6ca', '#d9e1e4', '#a9b3b7'], street: ['#c0c9cd', '#dde5e8', '#adb7bb'] }
    }
  };

  var state = {
    season: 'summer',
    time: 15,
    playing: true,
    speed: 1,
    labels: true,
    selected: null
  };

  var tmpColor = new T.Color();

  function applySeason(name) {
    state.season = name;
    var s = SEASONS[name];
    grassMat.color.set(s.grass);
    waterBankMat.color.set(s.bank);
    padMat.color.set(s.pad);
    waterUniforms.uDeep.value.set(s.water[0]);
    waterUniforms.uShallow.value.set(s.water[1]);

    var pal = s.trees;
    for (var i = 0; i < treeList.length; i++) {
      var t = treeList[i];
      var list = pal[t.kind] || pal.street;
      var c = list[Math.floor(t.r * list.length) % list.length];
      tmpColor.set(c);
      tmpColor.offsetHSL(0, 0, (t.r - 0.5) * 0.06);
      canopy.setColorAt(i, tmpColor);
    }
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;

    var winter = name === 'winter';
    snowCaps.forEach(function (m) { m.visible = winter; });

    // 겨울엔 나무가 조금 작아 보이게(잎이 적은 느낌)
    var dummy = new T.Object3D();
    for (var j = 0; j < treeList.length; j++) {
      var tr = treeList[j];
      var crown = 3.5 * tr.s * (winter ? 0.86 : 1);
      var h = 7.2 * tr.s;
      dummy.position.set(tr.x, h + crown * 0.6, tr.z);
      dummy.scale.set(crown, crown * (tr.kind === 'bank' ? 0.85 : 1.05), crown);
      dummy.rotation.y = tr.r * 6.28;
      dummy.updateMatrix();
      canopy.setMatrixAt(j, dummy.matrix);
    }
    canopy.instanceMatrix.needsUpdate = true;

    document.querySelectorAll('#seasonRow .chip').forEach(function (b) {
      var on = b.dataset.season === name;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ───────────────────────────── 하늘 · 시간 ───────────────────────────── */
  var SKY_KEYS = [
    { h: 0.0, top: '#060b1a', bot: '#101b33', sun: '#8fa6d8', sunI: 0.0, ambI: 0.10, ambC: '#2a3a66' },
    { h: 4.4, top: '#070c1e', bot: '#16223d', sun: '#8fa6d8', sunI: 0.0, ambI: 0.11, ambC: '#2a3a66' },
    { h: 6.0, top: '#20305a', bot: '#d98a5a', sun: '#ff9a5a', sunI: 0.22, ambI: 0.22, ambC: '#6a6a86' },
    { h: 7.6, top: '#5b8fc9', bot: '#c4dcf2', sun: '#ffd9b0', sunI: 0.85, ambI: 0.44, ambC: '#b8c8dd' },
    { h: 12.0, top: '#3f7fc4', bot: '#b3d3ef', sun: '#fff6e6', sunI: 1.15, ambI: 0.56, ambC: '#cfe0f2' },
    { h: 16.4, top: '#4a83c0', bot: '#cfd9d2', sun: '#ffe2b8', sunI: 0.95, ambI: 0.48, ambC: '#c8d4cf' },
    { h: 18.3, top: '#33456f', bot: '#f0a563', sun: '#ff9a55', sunI: 0.55, ambI: 0.32, ambC: '#8a7a86' },
    { h: 19.7, top: '#141f3e', bot: '#4c4568', sun: '#b06a5a', sunI: 0.10, ambI: 0.17, ambC: '#4a4466' },
    { h: 21.0, top: '#080f24', bot: '#141f3c', sun: '#8fa6d8', sunI: 0.0, ambI: 0.10, ambC: '#2a3a66' },
    { h: 24.0, top: '#060b1a', bot: '#101b33', sun: '#8fa6d8', sunI: 0.0, ambI: 0.10, ambC: '#2a3a66' }
  ].map(function (k) {
    return {
      h: k.h, sunI: k.sunI, ambI: k.ambI,
      top: new T.Color(k.top), bot: new T.Color(k.bot),
      sun: new T.Color(k.sun), ambC: new T.Color(k.ambC)
    };
  });

  var skyTop = new T.Color(), skyBot = new T.Color(), skySun = new T.Color(), skyAmb = new T.Color();
  var sunDir = new T.Vector3();
  var WHITE_C = new T.Color(0xffffff);
  var GROUND_DAY = new T.Color(0x39412f);
  var GROUND_NIGHT = new T.Color(0x1b2028);

  function applyTime(hour) {
    hour = ((hour % 24) + 24) % 24;
    state.time = hour;

    var a = (hour - 6) / 12 * Math.PI;     // 6시=0, 12시=π/2, 18시=π
    var elev = Math.sin(a);
    var day = smooth(-0.04, 0.20, elev);
    var night = 1 - day;

    // 태양 위치 (동 → 남 → 서)
    var R = 2400;
    var sx = Math.cos(a) * R;
    var sy = elev * R;
    var sz = R * 0.34;
    sunDir.set(sx, sy, sz).normalize();

    // 하늘 키프레임 보간
    var i0 = 0;
    for (var i = 0; i < SKY_KEYS.length - 1; i++) {
      if (hour >= SKY_KEYS[i].h && hour <= SKY_KEYS[i + 1].h) { i0 = i; break; }
    }
    var k0 = SKY_KEYS[i0], k1 = SKY_KEYS[i0 + 1];
    var t = k1.h === k0.h ? 0 : (hour - k0.h) / (k1.h - k0.h);
    skyTop.copy(k0.top).lerp(k1.top, t);
    skyBot.copy(k0.bot).lerp(k1.bot, t);
    skySun.copy(k0.sun).lerp(k1.sun, t);
    skyAmb.copy(k0.ambC).lerp(k1.ambC, t);

    skyUniforms.topColor.value.copy(skyTop);
    skyUniforms.bottomColor.value.copy(skyBot);
    skyUniforms.sunColor.value.copy(skySun);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.night.value = night;

    scene.fog.color.copy(skyBot).lerp(skyTop, 0.35);

    // 태양 · 달
    sunMesh.position.copy(sunDir).multiplyScalar(3200);
    sunMesh.visible = elev > -0.12;
    sunMesh.material.color.copy(skySun).lerp(WHITE_C, 0.45);
    moonMesh.position.set(-sunDir.x, -sunDir.y, -sunDir.z).multiplyScalar(3300);
    moonMesh.visible = elev < 0.16;
    moonMesh.material.opacity = 1;
    starField.material.opacity = Math.pow(night, 1.4) * 0.9;

    // 광원
    var sunI = lerp(k0.sunI, k1.sunI, t) * Math.max(0, smooth(-0.10, 0.12, elev)) * 0.85;
    sunLight.intensity = sunI;
    sunLight.color.copy(skySun);
    sunLight.position.set(sunDir.x * 1400, Math.max(60, sunDir.y * 1400), sunDir.z * 1400 + 40);

    hemi.intensity = lerp(k0.ambI, k1.ambI, t) * 0.42 + night * 0.06;
    hemi.color.copy(skyAmb).lerp(WHITE_C, 0.55);
    hemi.groundColor.copy(GROUND_DAY).lerp(GROUND_NIGHT, night);
    ambient.intensity = 0.02 + 0.03 * day;

    // 야간 발광
    for (var m = 0; m < nightMats.length; m++) {
      nightMats[m].emissiveIntensity = night * 1.05;
    }
    lampHeadMat.emissiveIntensity = night * 1.7;
    glowMat.opacity = night * 0.85;
    headMat.emissiveIntensity = night * 2.0;
    tailMat.emissiveIntensity = night * 1.5;
    waterUniforms.uNight.value = night;

    // UI
    var hh = Math.floor(hour) % 24;
    var mm = Math.floor((hour - Math.floor(hour)) * 60);
    var text = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    if (clockOut.textContent !== text) clockOut.textContent = text;
    if (document.activeElement !== timeSlider) timeSlider.value = String(hour.toFixed(2));
    var part = hour < 5 ? '새벽' : hour < 8 ? '아침' : hour < 11 ? '오전' : hour < 14 ? '점심' : hour < 17 ? '오후' : hour < 19.5 ? '저녁' : hour < 22 ? '밤' : '심야';
    timeSlider.setAttribute('aria-valuetext', text + ' · ' + part);
  }

  /* ───────────────────────────── 카메라 프리셋 ───────────────────────────── */
  var PRESETS = [
    { id: 'overview', label: '전경', cam: [492, 356, 584], tgt: [4, 24, -120] },
    { id: 'greenfactory', label: '그린팩토리', cam: [-118, 122, 168], tgt: [-280, 62, 12], landmark: 'greenfactory' },
    { id: 'naver1784', label: '1784', cam: [-134, 126, -8], tgt: [-284, 62, -150], landmark: 'naver1784' },
    { id: 'doosan', label: '두산타워', cam: [-140, 152, -300], tgt: [-268, 74, -400], landmark: 'doosan' },
    { id: 'tancheon', label: '탄천', cam: [132, 92, 250], tgt: [-4, 6, -130], landmark: 'tancheon' },
    { id: 'grc', label: 'HD현대 GRC', cam: [122, 176, -66], tgt: [300, 38, -250], landmark: 'grc' },
    { id: 'jobworld', label: '한국잡월드', cam: [156, 158, -282], tgt: [310, 74, -418], landmark: 'jobworld' },
    { id: 'top', label: '위에서', cam: [6, 940, 360], tgt: [10, 0, -140] }
  ];

  var tween = null;
  function goPreset(id) {
    var p = null;
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) p = PRESETS[i];
    if (!p) return;
    tween = {
      t: 0, dur: 1.15,
      fromCam: camera.position.clone(), toCam: new T.Vector3().fromArray(p.cam),
      fromTgt: controls.target.clone(), toTgt: new T.Vector3().fromArray(p.tgt)
    };
    controls.enabled = false;
    document.querySelectorAll('#presetRow .chip').forEach(function (b) {
      b.classList.toggle('on', b.dataset.preset === id);
    });
    if (p.landmark) {
      if (p.landmark === 'tancheon') showInfo('tancheon');
      else selectLandmark(p.landmark);
    }
  }

  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  /* ───────────────────────────── 정보 카드 ───────────────────────────── */
  var infoEl = document.getElementById('info');
  var infoKicker = document.getElementById('infoKicker');
  var infoName = document.getElementById('infoName');
  var infoMeta = document.getElementById('infoMeta');
  var infoDesc = document.getElementById('infoDesc');

  var EXTRA_INFO = {
    tancheon: {
      kicker: 'RIVER',
      name: '탄천',
      meta: ['남북으로 흐르는 하천', '산책로 · 자전거길', '불정교 · 정자교'],
      desc: '분당을 남북으로 가르는 물길. 양안에 산책로와 가로수가 이어지고, 불정교·정자교 같은 차도 교량과 보행교가 강을 건넙니다. 봄이면 벚꽃, 밤이면 가로등 불빛이 물에 비칩니다.'
    }
  };

  function showInfo(id) {
    var data = LANDMARKS[id] ? LANDMARKS[id].info : EXTRA_INFO[id];
    if (!data) return;
    infoKicker.textContent = data.kicker || 'LANDMARK';
    infoName.textContent = data.name;
    infoMeta.innerHTML = '';
    (data.meta || []).forEach(function (m) {
      var li = document.createElement('li');
      li.textContent = m;
      infoMeta.appendChild(li);
    });
    infoDesc.textContent = data.desc;
    infoEl.hidden = false;
    state.selected = id;
  }

  function selectLandmark(id) {
    Object.keys(LANDMARKS).forEach(function (k) {
      var lm = LANDMARKS[k];
      var on = k === id;
      lm.ring.visible = on;
      if (on) lm.ring.material.opacity = 0.9;
    });
    showInfo(id);
  }

  function clearSelection() {
    state.selected = null;
    Object.keys(LANDMARKS).forEach(function (k) {
      LANDMARKS[k].ring.visible = false;
    });
    infoEl.hidden = true;
  }

  document.getElementById('infoClose').addEventListener('click', clearSelection);

  /* ───────────────────────────── 포인터 · 픽킹 ───────────────────────────── */
  var raycaster = new T.Raycaster();
  var ndc = new T.Vector2();
  var tooltip = document.getElementById('tooltip');
  var hoverPos = { x: 0, y: 0, valid: false };
  var hoverId = null;
  var hoverDirty = false;
  var down = null, dragging = false;

  function pickAt(cx, cy) {
    var rect = canvas.getBoundingClientRect();
    ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hits = raycaster.intersectObjects(landmarkMeshes, false);
    return hits.length ? hits[0].object.userData.landmark : null;
  }

  canvas.addEventListener('pointerdown', function (e) {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    dragging = false;
  });
  canvas.addEventListener('pointermove', function (e) {
    if (down) {
      if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 7) dragging = true;
    }
    if (e.pointerType === 'mouse' || (e.pointerType === 'pen')) {
      hoverPos.x = e.clientX; hoverPos.y = e.clientY; hoverPos.valid = true;
      hoverDirty = true;
    }
  });
  canvas.addEventListener('pointerup', function (e) {
    var wasDrag = dragging;
    down = null;
    if (wasDrag) return;
    var id = pickAt(e.clientX, e.clientY);
    if (id) selectLandmark(id);
  });
  canvas.addEventListener('pointerleave', function () {
    hoverPos.valid = false;
    hoverId = null;
    tooltip.hidden = true;
  });

  function updateHover() {
    if (!hoverPos.valid || !hoverDirty) return;
    hoverDirty = false;
    var id = pickAt(hoverPos.x, hoverPos.y);
    if (id !== hoverId) {
      hoverId = id;
      canvas.style.cursor = id ? 'pointer' : 'grab';
    }
    if (!id) { tooltip.hidden = true; return; }
    var data = LANDMARKS[id].info;
    tooltip.innerHTML = '<b>' + data.name + '</b><span>' + (data.meta[0] || '') + '</span>';
    tooltip.hidden = false;
    var x = clamp(hoverPos.x, 120, window.innerWidth - 120);
    tooltip.style.left = x + 'px';
    tooltip.style.top = hoverPos.y + 'px';
  }

  /* ───────────────────────────── UI 구성 ───────────────────────────── */
  var presetRow = document.getElementById('presetRow');
  PRESETS.forEach(function (p) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = p.label;
    b.dataset.preset = p.id;
    b.addEventListener('click', function () { goPreset(p.id); });
    presetRow.appendChild(b);
  });

  var seasonRow = document.getElementById('seasonRow');
  ['spring', 'summer', 'autumn', 'winter'].forEach(function (s) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = SEASONS[s].label;
    b.dataset.season = s;
    b.addEventListener('click', function () { applySeason(s); });
    seasonRow.appendChild(b);
  });

  var speedRow = document.getElementById('speedRow');
  [1, 2, 4].forEach(function (sp) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = '×' + sp;
    b.dataset.speed = String(sp);
    b.addEventListener('click', function () { setSpeed(sp); });
    speedRow.appendChild(b);
  });

  function setSpeed(sp) {
    state.speed = sp;
    document.querySelectorAll('#speedRow .chip').forEach(function (b) {
      var on = Number(b.dataset.speed) === sp;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  var timeSlider = document.getElementById('timeSlider');
  var clockOut = document.getElementById('clock');
  var playBtn = document.getElementById('playBtn');

  timeSlider.addEventListener('input', function () {
    applyTime(parseFloat(timeSlider.value));
  });

  function setPlaying(on) {
    state.playing = on;
    playBtn.textContent = on ? '❚❚' : '▶';
    playBtn.setAttribute('aria-label', on ? '일시정지' : '재생');
    playBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  playBtn.addEventListener('click', function () { setPlaying(!state.playing); });

  var labelsToggle = document.getElementById('labelsToggle');
  labelsToggle.addEventListener('click', function () {
    state.labels = !state.labels;
    Object.keys(LANDMARKS).forEach(function (k) { LANDMARKS[k].label.visible = state.labels; });
    labelsToggle.classList.toggle('on', state.labels);
    labelsToggle.setAttribute('aria-pressed', state.labels ? 'true' : 'false');
  });

  document.getElementById('resetView').addEventListener('click', function () {
    clearSelection();
    goPreset('overview');
  });

  /* ───────────────────────────── 리사이즈 ───────────────────────────── */
  var panel = document.getElementById('panel');
  function syncPanelHeight() {
    // #panel은 하단에 고정, info 카드가 겹치지 않도록 높이를 CSS 변수로 전달
    var h = panel.getBoundingClientRect().height;
    document.documentElement.style.setProperty('--panel-h', Math.round(h + 10) + 'px');
  }

  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    var aspect = w / h;
    camera.aspect = aspect;
    // 세로 화면에서는 화면 폭이 좬아 프리셋 구도가 잘리므로 화각을 넓혀 보정
    camera.fov = aspect < 1 ? Math.min(64, 42 * Math.pow(1 / aspect, 0.45)) : 42;
    camera.updateProjectionMatrix();
    syncPanelHeight();
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', function () { setTimeout(onResize, 120); });
  if (window.ResizeObserver) new ResizeObserver(syncPanelHeight).observe(panel);

  /* ───────────────────────────── 루프 ───────────────────────────── */
  var clock = new T.Clock();
  var elapsed = 0;
  var lowerHour = -1;

  function tick() {
    var raw = clock.getDelta();
    var dt = Math.min(raw, 0.08);
    elapsed += dt;

    if (state.playing) {
      var next = state.time + dt * (1 / 1.5) * state.speed;
      if (next >= 24) next -= 24;
      applyTime(next);
    }

    waterUniforms.uTime.value = elapsed;
    updateVehicles(dt);

    // 선택 링 펄스
    var sel = state.selected && LANDMARKS[state.selected];
    if (sel && sel.ring.visible) {
      var pulse = 0.55 + 0.35 * Math.sin(elapsed * 2.6);
      sel.ring.material.opacity = pulse;
      var s2 = 1 + 0.02 * Math.sin(elapsed * 2.2);
      sel.ring.scale.set(s2, s2, s2);
    }

    if (tween) {
      tween.t += Math.min(raw, 0.25) / tween.dur;
      var k = easeInOut(clamp(tween.t, 0, 1));
      camera.position.lerpVectors(tween.fromCam, tween.toCam, k);
      controls.target.lerpVectors(tween.fromTgt, tween.toTgt, k);
      if (tween.t >= 1) {
        tween = null;
        controls.enabled = true;
      }
    }

    controls.update();
    updateHover();

    // 라벨은 거리에 상관없이 화면에서 거의 같은 크기로 보이게
    if (state.labels) {
      for (var li = 0; li < labelList.length; li++) {
        var sp2 = labelList[li];
        var dd = camera.position.distanceTo(sp2.position);
        var lw = clamp(dd * 0.135, 24, 150);
        sp2.scale.set(lw, lw * 0.273, 1);
      }
    }

    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  /* ───────────────────────────── 시작 ───────────────────────────── */
  applySeason('summer');
  applyTime(15);
  setSpeed(1);
  setPlaying(true);
  syncPanelHeight();
  onResize();
  tick();

  // 디버그/검증용 최소 API
  window.__diorama = {
    setTime: function (h) { setPlaying(false); applyTime(h); },
    setSeason: applySeason,
    preset: goPreset,
    select: selectLandmark,
    play: setPlaying,
    debug: { scene: scene, renderer: renderer, camera: camera, controls: controls, sunLight: sunLight, state: state },
    getState: function () {
      return {
        season: state.season, time: state.time, playing: state.playing,
        speed: state.speed, selected: state.selected,
        landmarks: Object.keys(LANDMARKS),
        cars: vehicles.length,
        trees: treeList.length,
        cam: camera.position.toArray().map(function (v) { return Math.round(v); }),
        tgt: controls.target.toArray().map(function (v) { return Math.round(v); }),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles
      };
    }
  };
})();
