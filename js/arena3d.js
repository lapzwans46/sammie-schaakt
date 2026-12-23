/* =========================================================
   Schaak-arena - het 3D-bord
   Tekent bord en stukken en speelt zetten en gevechten af.
   Kent geen schaakregels: die staan in chess.js, het spel zelf in arena.js.
   Vakje i: x = kolom - 3.5, z = rij - 3.5 (wit staat vooraan, z = +3.5). 1 vakje = 1 eenheid.
   ========================================================= */
const Arena3D = (() => {
  const T = THREE;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const posOf = (i) => V((i % 8) - 3.5, 0, Math.floor(i / 8) - 3.5);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ease = {
    lin: (t) => t,
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2),
    out: (t) => 1 - (1 - t) ** 3,
    in: (t) => t * t * t,
    back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  };

  /* ---------- plaatjes (zelf getekend, geen bestanden) ---------- */
  function canvasTex(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  /* houtnerf in een rechthoek */
  function wood(g, x, y, w, h, base, line, n, vertical) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = base; g.fillRect(x, y, w, h);
    const L = vertical ? h : w, B = vertical ? w : h;
    const phase = rnd(0, 9), amp = rnd(1, 4);
    for (let k = 0; k < n; k++) {
      const o = rnd(-5, B + 5);
      g.strokeStyle = line; g.globalAlpha = rnd(0.05, 0.28); g.lineWidth = rnd(0.6, 2.6);
      g.beginPath();
      for (let s = 0; s <= 8; s++) {
        const a = (s / 8) * L, b = o + Math.sin(phase + s * 0.55 + o * 0.02) * amp;
        const px = vertical ? x + b : x + a, py = vertical ? y + a : y + b;
        if (s) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.stroke();
    }
    g.restore();
  }
  const BOARD = 9; // bord met rand, in vakjes
  const boardTex = () => canvasTex(2048, (g, S) => {
    const u = S / BOARD, e = u / 2;
    wood(g, 0, 0, S, S, '#5a3220', '#2a130a', 260, false);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const light = (r + c) % 2 === 0;
      const tint = rnd(-2, 2);
      const base = light ? `hsl(36 ${58 + tint}% ${76 + tint / 2}%)` : `hsl(20 ${44 + tint}% ${35 + tint / 2}%)`;
      wood(g, e + c * u, e + r * u, u, u, base, light ? '#a8713a' : '#2c130a', 34, true);
    }
    g.strokeStyle = '#d9a94e'; g.lineWidth = 6; g.strokeRect(e - 5, e - 5, 8 * u + 10, 8 * u + 10);
    g.fillStyle = '#f3d9a4'; g.font = `900 ${u * 0.3}px "Trebuchet MS", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k < 8; k++) {
      g.fillText('abcdefgh'[k], e + (k + 0.5) * u, S - e * 0.48);
      g.fillText(String(8 - k), e * 0.48, e + (k + 0.5) * u);
    }
  });
  const pieceTex = (base, line) => {
    const t = canvasTex(512, (g, S) => wood(g, 0, 0, S, S, base, line, 110, true));
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  };
  const starTex = () => canvasTex(128, (g, S) => {
    g.translate(S / 2, S / 2); g.beginPath();
    for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5 - Math.PI / 2, r = k % 2 ? S * 0.2 : S * 0.45; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#e79a00'; g.stroke(); g.fillStyle = '#ffe14d'; g.fill();
  });
  const glowTex = () => canvasTex(64, (g, S) => {
    const q = g.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
    q.addColorStop(0, '#fff'); q.addColorStop(0.35, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q; g.fillRect(0, 0, S, S);
  });
  const puffTex = () => canvasTex(128, (g, S) => {
    const q = g.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
    q.addColorStop(0, 'rgba(255,240,215,.85)'); q.addColorStop(0.5, 'rgba(240,215,180,.4)'); q.addColorStop(1, 'rgba(230,200,160,0)');
    g.fillStyle = q; g.fillRect(0, 0, S, S);
  });

  /* ---------- stukken ---------- */
  const HEIGHT = { P: 0.8, N: 1.08, B: 1.18, R: 0.92, Q: 1.36, K: 1.5 };
  // voet die elk stuk heeft: [straal, hoogte]
  const FOOT = [[0, 0], [0.36, 0], [0.38, 0.03], [0.38, 0.09], [0.34, 0.13], [0.35, 0.16], [0.33, 0.2], [0.26, 0.24]];
  const lathe = (pts, seg = 40) => new T.LatheGeometry(pts.map(([x, y]) => new T.Vector2(Math.max(x, 0.0001), y)), seg);
  const ball = (r, y, seg = 24) => new T.SphereGeometry(r, seg, 16).translate(0, y, 0);
  const merge = (list) => T.mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));

  function pieceGeometry(t) {
    const body = [], gold = [], dark = [];
    if (t === 'P') {
      body.push(lathe([...FOOT, [0.17, 0.32], [0.12, 0.42], [0.11, 0.49], [0.2, 0.51], [0.21, 0.535], [0.12, 0.56], [0.08, 0.57]]), ball(0.172, 0.65));
    } else if (t === 'R') {
      body.push(lathe([...FOOT, [0.21, 0.32], [0.19, 0.5], [0.2, 0.62], [0.28, 0.67], [0.29, 0.7], [0.29, 0.8], [0.21, 0.8], [0.2, 0.74], [0, 0.74]]));
      for (let k = 0; k < 6; k++) body.push(new T.BoxGeometry(0.1, 0.13, 0.17).translate(0.245, 0.845, 0).rotateY((k * Math.PI) / 3));
    } else if (t === 'B') {
      body.push(lathe([...FOOT, [0.17, 0.34], [0.115, 0.52], [0.1, 0.66], [0.2, 0.69], [0.21, 0.72], [0.12, 0.75], [0.16, 0.8], [0.185, 0.88], [0.165, 0.97], [0.1, 1.06], [0.04, 1.11], [0, 1.115]]));
      gold.push(ball(0.05, 1.14));
      dark.push(new T.BoxGeometry(0.17, 0.022, 0.2).rotateZ(0.7).translate(0.1, 0.97, 0).rotateY(-0.9));
    } else if (t === 'Q') {
      body.push(lathe([...FOOT, [0.2, 0.36], [0.13, 0.58], [0.115, 0.8], [0.22, 0.83], [0.23, 0.865], [0.14, 0.89], [0.15, 0.95], [0.2, 1.08], [0.255, 1.18], [0.22, 1.19], [0.13, 1.17], [0.1, 1.22], [0, 1.27]]));
      for (let k = 0; k < 8; k++) gold.push(ball(0.042, 0, 12).translate(0.235, 1.2, 0).rotateY((k * Math.PI) / 4));
      gold.push(ball(0.065, 1.3));
    } else if (t === 'K') {
      body.push(lathe([...FOOT, [0.21, 0.38], [0.14, 0.62], [0.125, 0.88], [0.23, 0.91], [0.24, 0.95], [0.15, 0.98], [0.16, 1.03], [0.225, 1.22], [0.21, 1.245], [0.12, 1.3], [0, 1.32]]));
      gold.push(new T.BoxGeometry(0.06, 0.22, 0.06).translate(0, 1.41, 0), new T.BoxGeometry(0.18, 0.06, 0.06).translate(0, 1.43, 0), new T.TorusGeometry(0.222, 0.018, 8, 32).rotateX(Math.PI / 2).translate(0, 1.21, 0));
    } else { // paard, kijkt naar +x
      body.push(lathe([...FOOT, [0.27, 0.27], [0, 0.29]]));
      const s = new T.Shape();
      s.moveTo(-0.23, 0.25);
      s.bezierCurveTo(-0.33, 0.5, -0.3, 0.82, -0.08, 0.97);
      s.lineTo(-0.045, 1.09); s.lineTo(0.05, 0.965);
      s.quadraticCurveTo(0.16, 0.92, 0.22, 0.82);
      s.quadraticCurveTo(0.3, 0.73, 0.385, 0.67);
      s.quadraticCurveTo(0.42, 0.6, 0.37, 0.545);
      s.quadraticCurveTo(0.31, 0.51, 0.25, 0.565);
      s.quadraticCurveTo(0.17, 0.61, 0.08, 0.6);
      s.bezierCurveTo(0.09, 0.5, 0.25, 0.42, 0.22, 0.25);
      s.closePath();
      const ex = (shape, depth, bevel) => new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.6, bevelSegments: 5, curveSegments: 14 }).translate(0, 0, -depth / 2);
      body.push(ex(s, 0.14, 0.055));
      // manen: een rij kammen langs de nek
      for (let k = 0; k < 7; k++) {
        const a = k / 6, x = -0.285 + a * a * 0.23 + (a < 0.25 ? 0.03 * (1 - a * 4) : 0), y = 0.4 + a * 0.55;
        body.push(new T.SphereGeometry(0.075, 12, 8).scale(1, 0.75, 0.75).rotateZ(-0.6).translate(x, y, 0));
      }
      for (const z of [-1, 1]) {
        dark.push(new T.SphereGeometry(0.03, 12, 10).translate(0.13, 0.81, z * 0.118), new T.SphereGeometry(0.014, 8, 6).translate(0.36, 0.625, z * 0.1));
        gold.push(new T.SphereGeometry(0.045, 14, 10).scale(1, 1, 0.3).translate(0.13, 0.81, z * 0.112));
      }
    }
    return { body: merge(body), gold: gold.length ? merge(gold) : null, dark: dark.length ? merge(dark) : null };
  }

  /* =========================================================
     HET BEELD
     ========================================================= */
  class View {
    constructor(wrap, { onTap = () => {} } = {}) {
      this.wrap = wrap;
      this.onTap = onTap;
      this.tweens = [];
      this.parts = [];
      this.pieces = new Map(); // vakje -> 3D-stuk
      this.speed = 1;
      this.fighting = false;
      this.dirty = true;
      const r = this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      r.shadowMap.enabled = true;
      r.shadowMap.type = T.PCFShadowMap;
      r.toneMapping = T.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.05;
      this.ratio = Math.min(window.devicePixelRatio || 1, 2);
      wrap.appendChild(r.domElement);
      wrap.insertAdjacentHTML('beforeend', '<div class="arena-skip">Tik om door te gaan</div>');
      this.skipEl = wrap.querySelector('.arena-skip');

      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(32, 1, 0.1, 80);
      this.buildRoom();
      this.buildPieces();
      this.shake = 0;
      this.resize = () => {
        const w = wrap.clientWidth || 300, h = wrap.clientHeight || 300;
        r.setPixelRatio(this.ratio); r.setSize(w, h, false);
        this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
        this.fitHome();
      };
      this.ro = new ResizeObserver(this.resize);
      this.ro.observe(wrap);
      this.resize();
      this.input();
      this.last = performance.now();
      this.frame = (now) => {
        if (this.dead) return;
        this.raf = requestAnimationFrame(this.frame);
        const real = (now - this.last) / 1000;
        this.last = now;
        this.step(Math.min(real, 0.05) * this.speed, real);
      };
      this.raf = requestAnimationFrame(this.frame);
    }

    buildRoom() {
      const s = this.scene;
      s.background = canvasTex(256, (g, S) => {
        const q = g.createLinearGradient(0, 0, 0, S);
        q.addColorStop(0, '#1d1538'); q.addColorStop(1, '#35265c');
        g.fillStyle = q; g.fillRect(0, 0, S, S);
      });
      const pm = new T.PMREMGenerator(this.renderer);
      this.env = pm.fromScene(new T.RoomEnvironment(), 0.04);
      pm.dispose();
      s.environment = this.env.texture;
      s.environmentIntensity = 0.38;
      s.add(new T.HemisphereLight('#fff3e0', '#5a4070', 0.45));
      const sun = new T.DirectionalLight('#ffe9c8', 2.1);
      sun.position.set(-5, 10, 4);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const c = sun.shadow.camera;
      c.left = c.bottom = -6.5; c.right = c.top = 6.5; c.near = 1; c.far = 24;
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
      s.add(sun);

      const table = new T.Mesh(new T.CircleGeometry(30, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: canvasTex(512, (g, S) => {
        const q = g.createRadialGradient(S / 2, S / 2, S * 0.05, S / 2, S / 2, S * 0.3);
        q.addColorStop(0, '#a884d6'); q.addColorStop(0.55, '#6a4b9a'); q.addColorStop(1, '#35265c');
        g.fillStyle = q; g.fillRect(0, 0, S, S);
      }), roughness: 1, envMapIntensity: 0 }));
      table.position.y = -0.52; table.receiveShadow = true;
      const side = new T.MeshStandardMaterial({ color: '#4a2817', roughness: 0.45 });
      const top = new T.MeshStandardMaterial({ map: boardTex(), roughness: 0.42 });
      const board = new T.Mesh(new T.BoxGeometry(BOARD, 0.5, BOARD), [side, side, top, side, side, side]);
      board.position.y = -0.25; board.receiveShadow = true; board.castShadow = true;
      s.add(table, board);
      this.marks = new T.Group();
      s.add(this.marks);
      this.markGeo = {
        square: new T.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2),
        dot: new T.CircleGeometry(0.17, 28).rotateX(-Math.PI / 2),
        ring: new T.RingGeometry(0.39, 0.48, 40).rotateX(-Math.PI / 2),
      };
      this.starTex = starTex(); this.puffTex = puffTex(); this.glowTex = glowTex();
      this.chunkGeo = [new T.BoxGeometry(1, 1, 1), new T.IcosahedronGeometry(0.65, 0), new T.BoxGeometry(1.4, 0.7, 0.9)];
    }

    buildPieces() {
      const std = (o) => new T.MeshStandardMaterial(o);
      const goldMat = std({ color: '#ffc648', metalness: 1, roughness: 0.25 });
      const darkMat = std({ color: '#160d12', roughness: 0.2 });
      this.mats = {
        w: std({ map: pieceTex('#f0d6a4', '#a86d2c'), roughness: 0.3 }),
        b: std({ map: pieceTex('#43273f', '#0d0510'), roughness: 0.27 }),
      };
      const ghost = (m) => { const g = m.clone(); g.transparent = true; g.opacity = 0.13; g.depthWrite = false; return g; };
      this.ghostOf = new Map([this.mats.w, this.mats.b, goldMat, darkMat].map((m) => [m, ghost(m)]));
      // spullen voor de gevechten; meestal onzichtbaar
      const glow = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: T.DoubleSide });
      const scepter = new T.Group();
      for (const g of [new T.CylinderGeometry(0.05, 0.06, 1.1, 16).translate(0, 0.45, 0), new T.SphereGeometry(0.2, 24, 16).translate(0, 1.1, 0), new T.TorusGeometry(0.21, 0.035, 10, 28).rotateX(Math.PI / 2).translate(0, 1.1, 0), new T.SphereGeometry(0.08, 16, 12).translate(0, 1.34, 0)]) {
        const m = new T.Mesh(g, goldMat); m.castShadow = true; scepter.add(m);
      }
      this.props = {
        beam: new T.Group().add(new T.Mesh(new T.CylinderGeometry(0.035, 0.05, 1, 16), glow('#ffffff', 0.95)), new T.Mesh(new T.CylinderGeometry(0.09, 0.13, 1, 16), glow('#4fe3ff', 0.4))),
        orb: new T.Mesh(new T.SphereGeometry(1, 20, 14), glow('#9ff4ff', 0.75)),
        storm: new T.Mesh(new T.CylinderGeometry(0.95, 0.3, 1.8, 24, 1, true).translate(0, 0.9, 0), glow('#f3c8ff', 0.2)),
        ring: new T.Mesh(new T.RingGeometry(0.42, 0.5, 48).rotateX(-Math.PI / 2), glow('#fff2b0', 0.9)),
        scepter,
      };
      this.hideProps();
      this.scene.add(...Object.values(this.props));
      this.geos = {};
      for (const t of 'PNBRQK') this.geos[t] = pieceGeometry(t);
      this.make = (p) => {
        const g = new T.Group(), geo = this.geos[p[1]];
        const add = (ge, mat) => { if (!ge) return; const m = new T.Mesh(ge, mat); m.castShadow = m.receiveShadow = true; m.userData.solid = mat; g.add(m); };
        add(geo.body, this.mats[p[0]]); add(geo.gold, goldMat); add(geo.dark, darkMat);
        g.userData.p = p;
        g.rotation.y = this.yaw(p);
        return g;
      };
    }
    /* paarden staan schuin, zodat je hun hoofd goed herkent */
    yaw(p) { return p[1] === 'N' ? (p[0] === 'w' ? 0.12 : -0.12) : 0; }

    /* camera zo dichtbij dat het hele bord net past */
    fitHome() {
      const cam = this.camera, dir = V(0, Math.sin(1.08), Math.cos(1.08));
      const pts = [];
      for (const x of [-4.5, 4.5]) for (const z of [-4.5, 4.5]) pts.push(V(x, z < 0 ? 0.95 : -0.3, z));
      const look = V(0, 0, 0);
      let d = 10;
      for (let k = 0; k < 60; k++) {
        cam.position.copy(look).addScaledVector(dir, d); cam.lookAt(look); cam.updateMatrixWorld();
        let lo = 9, hi = -9, wide = 0;
        for (const p of pts) { const q = p.clone().project(cam); lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); wide = Math.max(wide, Math.abs(q.x)); }
        look.z -= ((lo + hi) / 2) * 1.5;
        d *= 1 + (Math.max(wide, (hi - lo) / 2) / 0.975 - 1) * 0.7;
      }
      this.home = { pos: look.clone().addScaledVector(dir, d), look: look.clone() };
      if (!this.fighting) { this.cam = { pos: this.home.pos.clone(), look: this.home.look.clone() }; }
      this.dirty = true;
    }

    /* ---------- elke beeldverversing ---------- */
    step(dt, real) {
      const busy = this.tweens.length || this.parts.length || this.shake > 0;
      if (!busy && !this.dirty) { this.fps = null; return; }
      if (this.fighting && real < 0.5) (this.fps = this.fps || []).push(real);
      for (const t of this.tweens.slice()) {
        t.t += dt / t.dur;
        t.fn(t.ease(clamp(t.t, 0, 1)));
        if (t.t >= 1) { this.tweens.splice(this.tweens.indexOf(t), 1); t.done(); }
      }
      this.parts = this.parts.filter((p) => {
        p.life -= dt;
        if (p.life <= 0) { this.scene.remove(p.o); if (p.o.material !== p.keep) p.o.material.dispose(); return false; }
        p.v.y -= p.g * dt;
        p.o.position.addScaledVector(p.v, dt);
        if (p.spin) { p.o.rotation.x += p.spin.x * dt; p.o.rotation.y += p.spin.y * dt; p.o.rotation.z += p.spin.z * dt; }
        const onBoard = Math.abs(p.o.position.x) < 4.5 && Math.abs(p.o.position.z) < 4.5;
        const floor = (onBoard ? 0 : -0.5) + (p.r || 0);
        if (p.g && p.r && p.o.position.y < floor && p.v.y < 0) {
          p.o.position.y = floor; p.v.y *= -0.42; p.v.x *= 0.72; p.v.z *= 0.72; p.spin.multiplyScalar(0.6);
        }
        const f = clamp(p.life / p.fade, 0, 1);
        if (p.o.isSprite) { p.o.material.opacity = f; p.o.scale.setScalar(p.size * (1 + (1 - p.life / p.total) * p.grow)); } else p.o.scale.setScalar(p.size * f);
        return true;
      });
      this.shake = Math.max(0, this.shake - dt * 1.4);
      const k = this.shake * this.shake * 0.5;
      this.camera.position.copy(this.cam.pos).add(V(rnd(-k, k), rnd(-k, k), rnd(-k, k)));
      this.camera.lookAt(this.cam.look);
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
    /* beweging van 'dur' seconden; fn krijgt 0..1 */
    tween(dur, fn, e = ease.inOut) {
      if (this.dead) return new Promise(() => {});
      if (this.skipping) { fn(1); return Promise.resolve(); }
      return new Promise((done) => this.tweens.push({ t: 0, dur, fn, ease: e, done }));
    }
    wait(dur) { return this.tween(dur, () => {}); }
    skip() {
      if (!this.fighting || this.skipping) return;
      this.skipping = true; this.speed = 1; this.shake = 0;
      const all = this.tweens; this.tweens = [];
      all.forEach((t) => { t.fn(t.ease(1)); t.done(); });
    }

    /* Nieuw spel: een lopende zet of gevecht helemaal afbreken (die gaat dus ook niet meer verder) */
    reset(board) {
      this.tweens = []; this.clearParts(); this.drag = null;
      this.fighting = this.skipping = false; this.speed = 1;
      this.cam = { pos: this.home.pos.clone(), look: this.home.look.clone() };
      this.skipEl.classList.remove('on');
      this.hideProps();
      this.marks.visible = true;
      this.sync(board);
    }

    /* ---------- stand op het bord ---------- */
    sync(board) {
      for (const o of this.pieces.values()) this.scene.remove(o);
      this.pieces.clear();
      board.forEach((p, i) => {
        if (!p) return;
        const o = this.make(p);
        o.position.copy(posOf(i));
        this.scene.add(o);
        this.pieces.set(i, o);
      });
      this.dirty = true;
    }
    /* selected, dests[{to,captured}], lastMove{from,to}, check, hint{from,to} */
    mark({ selected = null, dests = [], lastMove = null, check = -1, hint = null } = {}) {
      this.marks.children.slice().forEach((m) => { this.marks.remove(m); m.material.dispose(); });
      const add = (geo, i, color, opacity, y) => {
        const m = new T.Mesh(this.markGeo[geo], new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
        m.position.copy(posOf(i)); m.position.y = y; m.renderOrder = y * 1000;
        this.marks.add(m);
      };
      if (lastMove) { add('square', lastMove.from, '#ffd34d', 0.32, 0.004); add('square', lastMove.to, '#ffd34d', 0.42, 0.004); }
      if (check >= 0) add('square', check, '#ff2d3d', 0.75, 0.006);
      if (selected !== null) add('square', selected, '#ffd34d', 0.85, 0.008);
      if (hint) { add('square', hint.from, '#39d5ff', 0.75, 0.01); if (hint.to !== undefined) add('square', hint.to, '#39d5ff', 0.75, 0.01); }
      for (const d of dests) add(d.captured ? 'ring' : 'dot', d.to, d.captured ? '#ff3b4e' : '#3ddc6d', 0.95, 0.012);
      this.pieces.forEach((o, i) => { const y = i === selected ? 0.14 : 0; if (o.position.y !== y && !this.fighting) { const a = o.position.y; this.tween(0.12, (t) => { o.position.y = a + (y - a) * t; }); } });
      this.dirty = true;
    }

    /* ---------- aanraken ---------- */
    ray(e) {
      const b = this.renderer.domElement.getBoundingClientRect();
      if (!this.fighting) { this.camera.position.copy(this.cam.pos); this.camera.lookAt(this.cam.look); this.camera.updateMatrixWorld(); } // niet wachten op het volgende beeldje
      const rc = new T.Raycaster();
      rc.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.camera);
      return rc;
    }
    squareOf(e) {
      const p = this.ray(e).ray.intersectPlane(new T.Plane(V(0, 1, 0), 0), V(0, 0, 0));
      if (!p || Math.abs(p.x) > 4.4 || Math.abs(p.z) > 4.4) return null;
      return clamp(Math.floor(p.z + 4), 0, 7) * 8 + clamp(Math.floor(p.x + 4), 0, 7);
    }
    pieceAt(e) {
      const hit = this.ray(e).intersectObjects([...this.pieces.values()], true)[0];
      if (!hit) return null;
      for (const [i, o] of this.pieces) if (o === hit.object.parent) return i;
      return null;
    }
    input() {
      const el = this.renderer.domElement;
      this.canDrag = () => false;
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.fighting) { this.skip(); return; }
        const piece = this.pieceAt(e), square = this.squareOf(e);
        this.onTap(piece, square);
        const at = piece ?? square;
        if (at !== null && this.canDrag(at)) {
          this.drag = { i: at, x: e.clientX, y: e.clientY, o: this.pieces.get(at) };
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
        }
      });
      el.addEventListener('pointermove', (e) => {
        const d = this.drag;
        if (!d || this.fighting) return;
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
        d.moved = true; d.lastEvent = { clientX: e.clientX, clientY: e.clientY };
        const p = this.ray(e).ray.intersectPlane(new T.Plane(V(0, 1, 0), 0), V(0, 0, 0));
        if (p) d.o.position.set(clamp(p.x, -4.3, 4.3), 0.3, clamp(p.z, -4.3, 4.3));
        this.dirty = true;
      });
      const drop = () => {
        const d = this.drag;
        this.drag = null;
        if (!d || !d.moved || this.fighting) return;
        const to = this.squareOf(d.lastEvent);
        d.o.position.copy(posOf(d.i)); d.o.position.y = 0.14; this.dirty = true;
        if (to !== null && to !== d.i) { this.dropped = true; this.onTap(null, to); this.dropped = false; }
      };
      el.addEventListener('pointerup', drop);
      el.addEventListener('pointercancel', drop);
    }

    /* ---------- zetten ---------- */
    async slide(from, to, instant) {
      const o = this.pieces.get(from);
      if (!o) return;
      const a = posOf(from), b = posOf(to), hop = o.userData.p[1] === 'N' ? 1.3 : 0.16;
      this.pieces.delete(from); this.pieces.set(to, o);
      if (!instant) await this.tween(0.32 + a.distanceTo(b) * 0.05, (t) => { o.position.lerpVectors(a, b, t); o.position.y = Math.sin(t * Math.PI) * hop; });
      o.position.copy(b); this.dirty = true;
    }
    /* Speel een zet af. Slaan = gevecht. Daarna staat alles precies volgens 'after'. */
    async play(m, after) {
      const instant = this.dropped;
      this.marks.visible = false;
      if (m.captured) {
        const at = m.flag === 'ep' ? m.to + (m.piece[0] === 'w' ? 8 : -8) : m.to;
        await this.fight(m.from, m.to, at);
      } else {
        const jobs = [this.slide(m.from, m.to, instant)];
        if (m.flag === 'castleK') jobs.push(this.slide(m.to + 1, m.to - 1));
        if (m.flag === 'castleQ') jobs.push(this.slide(m.to - 2, m.to + 1));
        await Promise.all(jobs);
        ArenaSound.play('zet');
      }
      this.sync(after);
      if (m.promo) { const p = posOf(m.to); this.stars(p.clone().setY(0.8), 16); ArenaSound.play('ster'); }
      this.marks.visible = true;
    }

    /* ---------- vonken, stof en brokken ---------- */
    sprite(tex, pos, v, { life, size, grow = 0, g = 0, color = '#ffffff' }) {
      const o = new T.Sprite(new T.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false }));
      o.position.copy(pos); o.scale.setScalar(size);
      this.scene.add(o);
      this.parts.push({ o, v, g, life, total: life, fade: life * 0.6, size, grow });
    }
    stars(pos, n) {
      if (this.skipping) return;
      for (let k = 0; k < n; k++) { const a = rnd(0, 6.3), s = rnd(1, 2.6); this.sprite(this.starTex, pos, V(Math.cos(a) * s, rnd(2, 4.2), Math.sin(a) * s), { life: rnd(0.8, 1.4), size: rnd(0.16, 0.32), g: 6 }); }
    }
    dust(pos, n, speed) {
      if (this.skipping) return;
      for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, s = speed * rnd(0.7, 1.2); this.sprite(this.puffTex, pos.clone().add(V(Math.cos(a) * 0.2, 0.1, Math.sin(a) * 0.2)), V(Math.cos(a) * s, rnd(0.1, 0.5), Math.sin(a) * s), { life: rnd(0.5, 0.95), size: rnd(0.4, 0.7), grow: 1.6 }); }
    }
    shatter(o, push) {
      if (this.skipping) return;
      const p = o.userData.p, h = HEIGHT[p[1]], mat = this.mats[p[0]];
      for (let k = 0; k < 38; k++) {
        const y = (k / 38) * h, a = rnd(0, 6.283), r = rnd(0.02, y < 0.25 ? 0.32 : 0.17), size = rnd(0.07, 0.16);
        const c = new T.Mesh(this.chunkGeo[k % 3], mat);
        c.castShadow = true; c.scale.setScalar(size);
        c.position.set(o.position.x + Math.cos(a) * r, y * 0.5 + 0.08, o.position.z + Math.sin(a) * r);
        this.scene.add(c);
        const life = rnd(1.5, 2.4), out = rnd(1, 3.2);
        this.parts.push({ o: c, keep: mat, v: V(Math.cos(a) * out + push.x, rnd(1.2, 4.6), Math.sin(a) * out + push.z), g: 9.5, life, total: life, fade: 0.45, size, r: size * 0.45, spin: V(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)) });
      }
    }

    /* ---------- camera ---------- */
    fly(pos, look, dur, e) {
      const a = this.cam.pos.clone(), b = this.cam.look.clone();
      return this.tween(dur, (t) => { this.cam.pos.lerpVectors(a, pos, t); this.cam.look.lerpVectors(b, look, t); }, e);
    }
    /* stukken die in de weg staan worden doorzichtig */
    ghosts(eye, targets, keep) {
      this.pieces.forEach((o) => {
        let hide = false;
        if (!keep.includes(o)) {
          for (const q of targets) {
            const d = q.clone().sub(eye), w = o.position.clone().setY(0.5).sub(eye);
            const t = w.dot(d) / d.lengthSq();
            if (t > 0 && t < 1.02 && w.addScaledVector(d, -t).length() < 0.85) hide = true;
          }
        }
        o.children.forEach((m) => { m.material = hide ? this.ghostOf.get(m.userData.solid) : m.userData.solid; m.castShadow = !hide; });
      });
    }

    /* =========================================================
       GEVECHTEN
       Elk soort stuk heeft een eigen aanval. Alles bij elkaar (camera heen en terug) duurt hooguit 3 seconden.
       me = wie slaat, foe = wie geslagen wordt; A = van, B = naar, F = waar de ander staat (anders dan B bij en passant)
       ========================================================= */
    async fight(from, to, at) {
      const me = this.pieces.get(from), foe = this.pieces.get(at);
      if (!me || !foe) return;
      this.fighting = true; this.skipping = false; this.fps = null;
      const A = posOf(from), B = posOf(to), F = posOf(at);
      me.position.copy(A);
      me.rotation.order = foe.rotation.order = 'YXZ';
      const dir = F.clone().sub(A).setY(0).normalize();
      const type = me.userData.p[1];
      // van opzij kijken, altijd aan de kant van de speler (voorkant van het bord)
      const side = V(-dir.z, 0, dir.x);
      if (side.z < 0 || (Math.abs(side.z) < 0.01 && side.x < 0)) side.negate();
      const mid = A.clone().lerp(F, 0.5), far = A.distanceTo(F);
      // zo ver weg dat ze allebei ruim in beeld blijven, ook als ze ver uit elkaar staan
      const dist = (far + 2.3) / 0.573;
      const eye = mid.clone().addScaledVector(side, dist * 0.86).add(V(0, dist * 0.46, dist * 0.18));
      const look = mid.clone().setY({ N: 0.95, Q: 0.9, B: 0.8, K: 0.8 }[type] || 0.6);
      this.ghosts(eye, [A.clone().setY(0.5), F.clone().setY(0.5), mid.clone().setY(0.5)], [me, foe]);
      this.skipEl.classList.add('on');
      await this.fly(eye, look, 0.38);
      const how = { P: 'headbutt', N: 'horse', B: 'magic', R: 'ram', Q: 'whirl', K: 'smash' }[type];
      await this[how](me, foe, A, B, F, dir);
      this.hideProps();
      this.skipEl.classList.remove('on');
      this.ghosts(eye, [], []);
      await this.fly(this.home.pos.clone(), this.home.look.clone(), 0.38);
      if (this.skipping) this.clearParts();
      if (this.fps && this.fps.length > 20) {
        this.lastFps = Math.round(this.fps.length / this.fps.reduce((x, y) => x + y, 0));
        // hapert het? dan iets minder scherp tekenen
        if (this.lastFps < 38 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.5); this.fighting = false; this.resize(); }
      }
      this.fighting = false; this.skipping = false; this.speed = 1;
    }
    clearParts() { this.parts.forEach((p) => this.scene.remove(p.o)); this.parts = []; this.shake = 0; }
    hideProps() { for (const o of Object.values(this.props)) o.visible = false; }
    sound(n) { if (!this.skipping) ArenaSound.play(n); }
    boom(n) { if (!this.skipping) this.shake = n; }
    /* bibberen van angst */
    tremble(foe, F, t) { foe.position.x = F.x + Math.sin(t * 70) * 0.03; foe.rotation.z = Math.sin(t * 55) * 0.05; }
    /* voorover leunen in de richting 'dir' (ronde stukken; hoek in radialen) */
    lean(o, dir, a) { o.setRotationFromAxisAngle(V(dir.z, 0, -dir.x), a); }

    /* PION: aanloopje met kleine sprongetjes en dan een kopstoot; de ander vliegt van het bord */
    async headbutt(me, foe, A, B, F, dir) {
      const back = A.clone().addScaledVector(dir, -0.35), hit = F.clone().addScaledVector(dir, -0.55);
      await this.tween(0.42, (t) => {
        me.position.lerpVectors(A, back, t); me.position.y = Math.abs(Math.sin(t * Math.PI * 2)) * 0.12;
        this.lean(me, dir, -0.3 * t);
        this.tremble(foe, F, t);
      });
      this.sound('zoef');
      this.dust(back, 6, 0.9);
      await this.tween(0.28, (t) => { me.position.lerpVectors(back, hit, t); this.lean(me, dir, -0.3 + 1.15 * t); }, ease.in);
      this.sound('bonk'); this.boom(0.45);
      this.stars(F.clone().setY(0.6), 12); this.dust(F, 8, 1.5);
      this.sound('fluit');
      const axis = V(dir.z, 0, -dir.x), up = V(dir.x * 5, 0, dir.z * 5 - 2);
      await Promise.all([
        this.tween(0.85, (t) => {
          foe.setRotationFromAxisAngle(axis, t * 15);
          foe.position.copy(F).addScaledVector(up, t); foe.position.y = 4 * 2.1 * t * (1 - t) + t * 0.6;
          foe.scale.setScalar(1 - ease.in(t));
        }, ease.lin),
        this.tween(0.6, (t) => {
          me.position.lerpVectors(hit, B, t); me.position.y = Math.abs(Math.sin(t * Math.PI * 2)) * 0.25;
          this.lean(me, dir, 0.85 * (1 - t));
        }, ease.out),
      ]);
      foe.visible = false;
    }

    /* PAARD: steigeren, hoge sprong met salto, en bovenop de ander landen */
    async horse(me, foe, A, B, F, dir) {
      const y0 = me.rotation.y, y1 = Math.atan2(-dir.z, dir.x); // neus naar de tegenstander
      const turn = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0));
      this.sound('hinnik');
      // draaien en steigeren tegelijk
      await this.tween(0.5, (t) => {
        me.rotation.y = y0 + turn * Math.min(1, t * 3);
        const up = Math.sin(clamp((t - 0.1) / 0.9, 0, 1) * Math.PI);
        me.rotation.z = up * 0.65 + Math.sin(t * 30) * 0.05 * up;
        me.position.y = up * 0.18;
        this.tremble(foe, F, t);
      }, ease.lin);
      this.sound('zoef');
      this.dust(A, 8, 1);
      await this.tween(0.08, (t) => { me.scale.set(1 + 0.15 * t, 1 - 0.28 * t, 1 + 0.15 * t); });
      // de sprong, met slow motion op het hoogste punt
      const top = A.distanceTo(F) * 0.25 + 1.75, h = HEIGHT[foe.userData.p[1]];
      const look = this.cam.look.clone();
      await this.tween(0.64, (t) => {
        if (!this.skipping) this.speed = t > 0.35 && t < 0.62 ? 0.5 : 1.15;
        const s = 1 - Math.min(1, t * 6);
        me.scale.set(1 + 0.15 * s, 1 - 0.28 * s, 1 + 0.15 * s);
        me.position.lerpVectors(A, F, ease.inOut(t));
        me.position.y = 4 * top * t * (1 - t) + h * t;
        me.rotation.z = -Math.PI * 2 * ease.inOut(clamp((t - 0.12) / 0.76, 0, 1));
        this.cam.look.y = look.y + Math.sin(t * Math.PI) * 0.75;
        this.tremble(foe, F, t);
      }, ease.lin);
      this.speed = 1; this.cam.look.copy(look); me.rotation.z = 0;
      // BAM: plat, en uit elkaar
      this.sound('bam'); this.boom(0.6);
      this.dust(F, 16, 2.4);
      await this.tween(0.08, (t) => { this.flatten(foe, 0.75 * t); me.position.y = h * (1 - 0.75 * t); });
      foe.visible = false;
      this.shatter(foe, dir.clone().multiplyScalar(0.8));
      this.stars(F.clone().setY(0.7), 14);
      const yy = me.position.y;
      await this.tween(0.1, (t) => { me.position.y = yy * (1 - t); }, ease.in);
      // blij hupje en weer netjes staan
      const p0 = me.position.clone();
      await this.tween(0.5, (t) => {
        me.position.lerpVectors(p0, B, t);
        me.position.y = Math.sin(t * Math.PI) * 0.32;
        const q = Math.max(0, 0.2 - t); me.scale.set(1 + q, 1 - q, 1 + q);
        me.rotation.z = Math.sin(t * Math.PI * 2) * 0.16;
        me.rotation.y = y0 + turn * (1 - t);
      });
    }
    flatten(o, a) { o.scale.set(1 + 0.6 * a, 1 - a, 1 + 0.6 * a); }

    /* LOPER: zweeft omhoog, laadt op en schiet een toverstraal; de ander lost op in sterretjes */
    async magic(me, foe, A, B, F) {
      this.sound('laden');
      const { beam, orb } = this.props, foeH = HEIGHT[foe.userData.p[1]] * 0.5;
      const tip = V(0, 0, 0);
      const charge = (s) => { tip.copy(me.position); tip.y += 1.16; orb.visible = !this.skipping; orb.position.copy(tip); orb.scale.setScalar(s); };
      await this.tween(0.55, (t) => {
        me.position.y = 0.55 * t; me.rotation.y = t * Math.PI * 4;
        charge(0.05 + t * 0.2);
        this.tremble(foe, F, t);
        if (Math.random() < 0.4) { const a = rnd(0, 6.3); this.spark(tip.clone().add(V(Math.cos(a) * 0.6, rnd(-0.3, 0.4), Math.sin(a) * 0.6)), V(-Math.cos(a) * 1.6, 0, -Math.sin(a) * 1.6), '#7df0ff', 0.35); }
      });
      this.sound('straal'); this.boom(0.3);
      const end = F.clone().setY(foeH), d = end.clone().sub(tip), L = d.length();
      beam.visible = !this.skipping;
      beam.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
      await this.tween(0.6, (t) => {
        const len = L * Math.min(1, t * 6), w = 0.75 + 0.25 * Math.sin(t * 60);
        beam.scale.set(w, len, w); beam.position.copy(tip).addScaledVector(d, len / L / 2);
        charge(0.25 + 0.05 * Math.sin(t * 50));
        const k = clamp((t - 0.17) / 0.83, 0, 1);
        foe.rotation.set(0, k * k * 26, 0); foe.position.copy(F); foe.position.y = k * 0.55;
        foe.scale.setScalar(1 - ease.in(k));
        if (Math.random() < 0.6) { const a = rnd(0, 6.3); this.spark(end.clone().add(V(Math.cos(a) * 0.3, rnd(-0.3, 0.6), Math.sin(a) * 0.3)), V(Math.cos(a), rnd(0.5, 2), Math.sin(a)), pick(['#7df0ff', '#ff9df5', '#fff2a0']), 0.6); }
      }, ease.lin);
      foe.visible = beam.visible = orb.visible = false;
      this.sound('ster');
      this.stars(F.clone().setY(0.9), 22); this.dust(F, 10, 1.2);
      const p0 = me.position.clone();
      await this.tween(0.55, (t) => { me.position.lerpVectors(p0, B, ease.inOut(t)); me.position.y = p0.y * (1 - ease.in(t)); me.rotation.y = t * Math.PI * 2; }, ease.lin);
      this.sound('zet');
    }

    /* TOREN: schraapt met zijn voet en dendert als stormram dwars door de ander heen */
    async ram(me, foe, A, B, F, dir) {
      const back = A.clone().addScaledVector(dir, -0.4), n = this.count = {};
      this.sound('grom');
      await this.tween(0.55, (t) => {
        me.position.lerpVectors(A, back, t);
        me.position.x += Math.sin(t * 60) * 0.035; me.position.y = Math.abs(Math.sin(t * 22)) * 0.05;
        this.lean(me, dir, -0.18 * t); this.tremble(foe, F, t);
        this.every(n, t, 4, () => this.dust(back, 4, 0.8));
      }, ease.lin);
      this.sound('dender');
      await this.tween(0.3 + A.distanceTo(F) * 0.03, (t) => {
        me.position.lerpVectors(back, F, t); this.lean(me, dir, -0.18 + 0.5 * t);
        this.every(n, 1 + t, 6, () => { this.dust(me.position, 5, 0.9); this.boom(0.2); });
      }, ease.in);
      foe.visible = false;
      this.sound('bam'); this.boom(0.7);
      this.shatter(foe, dir.clone().multiplyScalar(3.4)); this.dust(F, 16, 2.6); this.stars(F.clone().setY(0.6), 10);
      const over = F.clone().addScaledVector(dir, 0.45);
      await this.tween(0.22, (t) => { me.position.lerpVectors(F, over, t); this.lean(me, dir, 0.32); }, ease.out);
      await this.tween(0.45, (t) => { me.position.lerpVectors(over, B, t); this.lean(me, dir, 0.32 * (1 - t)); }, ease.back);
      this.sound('zet');
    }

    /* KONINGIN: wordt een wervelstorm vol vonken; de ander wordt opgetild en weggeslingerd */
    async whirl(me, foe, A, B, F, dir) {
      this.sound('wervel');
      const cone = this.props.storm, n = {};
      const storm = (p, s, t) => {
        cone.visible = !this.skipping; cone.position.copy(p).setY(0); cone.scale.set(s, 1, s); cone.rotation.y = t;
        for (let k = 0; k < 2; k++) { const a = rnd(0, 6.3), y = rnd(0.1, 1.7), r = (0.3 + y * 0.3) * s; this.spark(V(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r), V(-Math.sin(a) * 2.4, 0.9, Math.cos(a) * 2.4), pick(['#ffd34d', '#ff8be0', '#ffffff']), 0.4); }
      };
      let spin = 0;
      const turn = (v) => { spin += v; me.rotation.set(0, spin, 0); };
      await this.tween(0.45, (t) => { turn(0.1 + t * 0.7); me.position.y = 0.12 * t; storm(A, 0.2 + t * 0.7, spin); this.tremble(foe, F, t); }, ease.lin);
      const near = F.clone().addScaledVector(dir, -0.3);
      await this.tween(0.3 + A.distanceTo(F) * 0.02, (t) => { turn(0.8); me.position.lerpVectors(A, near, t); me.position.y = 0.12; storm(me.position, 0.9, spin); this.every(n, t, 4, () => this.dust(me.position, 4, 1.2)); });
      this.boom(0.3);
      const h = this.cam.look.y;
      await this.tween(0.6, (t) => {
        turn(0.8); me.position.lerpVectors(near, B, t); me.position.y = 0.12; storm(me.position, 0.9 + t * 0.2, spin);
        const a = t * 17, r = 0.25 + t * 0.55;
        foe.position.set(F.x + Math.cos(a) * r, 0.3 + t * 1.7, F.z + Math.sin(a) * r); foe.rotation.set(t * 5, a, t * 4);
        this.cam.look.y = h + t * 0.4;
      }, ease.lin);
      this.sound('fluit'); this.stars(foe.position.clone(), 14);
      const p0 = foe.position.clone(), out = V(dir.x * 5, 1.6, dir.z * 5 - 2.5);
      await this.tween(0.5, (t) => {
        foe.position.copy(p0).addScaledVector(out, t); foe.rotation.x += 0.5; foe.scale.setScalar(1 - ease.in(t));
        turn(0.8 * (1 - t)); me.position.y = 0.12 * (1 - t); storm(B, 1.1 * (1 - t) + 0.01, spin);
        this.cam.look.y = h + 0.4 * (1 - t);
      }, ease.lin);
      foe.visible = cone.visible = false;
    }

    /* KONING: tovert een reuzenscepter tevoorschijn en geeft een enorme dreun */
    async smash(me, foe, A, B, F, dir) {
      const { scepter, ring } = this.props;
      const back = A.clone().addScaledVector(dir, -0.25);
      const side = V(-dir.z, 0, dir.x);
      const hold = (a) => { // a = hoek van de scepter: 0 = rechtop, groter = naar de tegenstander toe
        scepter.visible = !this.skipping;
        scepter.position.copy(me.position).addScaledVector(side, 0.3).addScaledVector(dir, 0.12); scepter.position.y += 0.45;
        scepter.setRotationFromAxisAngle(V(dir.z, 0, -dir.x), a);
      };
      this.sound('ster');
      await this.tween(0.4, (t) => { me.position.lerpVectors(A, back, t); hold(-0.5 * t); scepter.scale.setScalar(0.05 + 0.95 * ease.back(t)); this.tremble(foe, F, t); }, ease.lin);
      await this.tween(0.42, (t) => { me.position.y = Math.sin(t * Math.PI * 0.5) * 0.7; this.lean(me, dir, -0.25 * t); hold(-0.5 - 0.5 * t); this.tremble(foe, F, t); }, ease.out);
      this.sound('zoef');
      await this.tween(0.13, (t) => { me.position.y = 0.7 * (1 - t); this.lean(me, dir, -0.25 + 0.5 * t); hold(-1 + 2.5 * t); }, ease.in);
      this.sound('dreun'); this.boom(0.85);
      this.dust(F, 20, 3); this.stars(F.clone().setY(0.5), 16);
      ring.position.copy(F).setY(0.03);
      await this.tween(0.45, (t) => {
        ring.visible = !this.skipping; ring.scale.setScalar(0.3 + t * 4.5); ring.material.opacity = 0.9 * (1 - t);
        this.flatten(foe, 0.9 * Math.min(1, t * 8)); foe.rotation.set(0, 0, 0); foe.position.copy(F);
      }, ease.out);
      ring.visible = foe.visible = false;
      this.shatter(foe, V(0, 0, 0)); this.sound('kruimel');
      const p0 = me.position.clone();
      await this.tween(0.42, (t) => {
        me.position.lerpVectors(p0, B, t); me.position.y = Math.sin(t * Math.PI) * 0.3; this.lean(me, dir, 0.25 * (1 - t));
        hold(1.5 - 1.5 * t); scepter.scale.setScalar(Math.max(0.01, 1 - ease.in(t)));
      });
      this.sound('zet');
    }

    /* SCHAAKMAT: de koning wankelt en valt om, de winnaars springen, vuurwerk van sterren */
    async mate(k, winner) {
      const o = this.pieces.get(k);
      if (!o) return;
      this.fighting = true; this.skipping = false;
      this.marks.visible = false;
      const P = posOf(k), eye = V(P.x * 0.6, 3.4, P.z + 5.6), n = {};
      const team = [...this.pieces.values()].filter((x) => x.userData.p[0] === winner);
      this.ghosts(eye, [P.clone().setY(0.6)], [o]);
      this.skipEl.classList.add('on');
      await this.fly(eye, P.clone().setY(0.7), 0.5);
      this.sound('wankel');
      const dir = V(P.x > 0 ? -1 : 1, 0, 0.25).normalize();
      await this.tween(0.8, (t) => { this.lean(o, dir, Math.sin(t * 16) * 0.28 * t); }, ease.lin);
      // omvallen over de rand van de voet
      await this.tween(0.45, (t) => { this.lean(o, dir, t * 1.42); o.position.copy(P).addScaledVector(dir, 0.1 * t); o.position.y = 0.33 * Math.sin(t * 1.42) * 1; }, ease.in);
      this.sound('dreun'); this.boom(0.6); this.dust(P, 16, 2.2);
      await this.wait(0.25);
      this.ghosts(eye, [], []);
      const fly = this.fly(this.home.pos.clone(), this.home.look.clone(), 0.6);
      const party = this.tween(1.5, (t) => {
        team.forEach((x, i) => { x.position.y = Math.abs(Math.sin(t * Math.PI * 3 + i * 0.5)) * 0.4 * (1 - t); });
        this.every(n, t, 6, () => { this.stars(V(rnd(-3.5, 3.5), rnd(1, 2), rnd(-3, 3)), 12); this.sound('ster'); });
      }, ease.lin);
      await Promise.all([fly, party]);
      this.skipEl.classList.remove('on');
      if (this.skipping) this.clearParts();
      this.fighting = false; this.skipping = false; this.marks.visible = true; this.dirty = true;
    }

    /* iets een paar keer doen tijdens een beweging (n = geheugen, t = voortgang, per = keren per 1.0) */
    every(n, t, per, fn) { const k = Math.floor(t * per); if (k !== n.k) { n.k = k; if (!this.skipping) fn(); } }
    spark(pos, v, color, life) { if (!this.skipping) this.sprite(this.glowTex, pos, v, { life, size: rnd(0.1, 0.22), color }); }

    dispose() {
      this.dead = true;
      cancelAnimationFrame(this.raf);
      this.ro.disconnect();
      this.tweens = [];
      this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
      this.scene.background.dispose();
      this.starTex.dispose(); this.puffTex.dispose(); this.glowTex.dispose(); this.env.dispose();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
  }
  return { View };
})();
