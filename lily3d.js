// 3D stargazer lily scene, rendered into a character grid.
// Each cell keeps the nearest surface (z-buffer) and its lit color.
// The page fills every lit cell with a letter of the message.
(function (root) {
  const W = 108, H = 66, ASPECT = 2, S = 25, FOCAL = 7, YC = -0.2;
  const N = W * H;
  const zbuf = new Float32Array(N);
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  const kind = new Uint8Array(N); // 0 empty, 1 surface, 2 filament/pistil, 3 anther

  const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
  const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => ease((x - a) / (b - a));
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // camera
  let cy = 1, sy = 0, cp = 1, sp = 0;
  const LD = norm([-0.45, 0.65, 0.62]);
  const HD = norm([LD[0], LD[1], LD[2] + 1]);

  // finished-bloom geometry is recorded once, then only re-projected while it turns
  let REC = null, recN = 0, cache = null, cacheN = 0;
  function splat(x, y, z, nx, ny, nz, c, k) {
    if (REC) {
      if ((recN + 1) * 13 > REC.length) { const g = new Float32Array(REC.length * 2); g.set(REC); REC = g; }
      const o = recN * 13;
      REC[o] = x; REC[o + 1] = y; REC[o + 2] = z; REC[o + 3] = nx; REC[o + 4] = ny; REC[o + 5] = nz;
      REC[o + 6] = c[0]; REC[o + 7] = c[1]; REC[o + 8] = c[2]; REC[o + 9] = c[3]; REC[o + 10] = c[4]; REC[o + 11] = c[5];
      REC[o + 12] = k; recN++;
    }
    raster(x, y, z, nx, ny, nz, c, k);
  }
  const CR = [0, 0, 0, 0, 0, 0];
  function replayCache() {
    for (let n = 0; n < cacheN; n++) {
      const o = n * 13;
      CR[0] = cache[o + 6]; CR[1] = cache[o + 7]; CR[2] = cache[o + 8];
      CR[3] = cache[o + 9]; CR[4] = cache[o + 10]; CR[5] = cache[o + 11];
      raster(cache[o], cache[o + 1], cache[o + 2], cache[o + 3], cache[o + 4], cache[o + 5], CR, cache[o + 12]);
    }
  }

  function raster(x, y, z, nx, ny, nz, c, k) {
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const f = FOCAL / (FOCAL - z2);
    const ix = Math.floor(W / 2 + x1 * S * f);
    const iy = Math.floor(H / 2 - (y2 - YC) * S * f / ASPECT);
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
    const i = iy * W + ix;
    if (z2 <= zbuf[i]) return;
    let r = c[0], g = c[1], b = c[2], shade = 1, spec = 0;
    if (k === 1) {
      let mx = nx * cy + nz * sy;
      const mz1 = -nx * sy + nz * cy;
      let my = ny * cp - mz1 * sp, mz = ny * sp + mz1 * cp;
      if (mz < 0) { mx = -mx; my = -my; mz = -mz; r = c[3]; g = c[4]; b = c[5]; shade = 0.82; }
      const d = Math.max(0, mx * LD[0] + my * LD[1] + mz * LD[2]);
      const h = Math.max(0, mx * HD[0] + my * HD[1] + mz * HD[2]);
      shade *= 0.3 + 0.85 * d;
      spec = 0.28 * Math.pow(h, 28);
    }
    zbuf[i] = z2;
    R[i] = Math.min(255, r * shade + 255 * spec);
    G[i] = Math.min(255, g * shade + 255 * spec);
    B[i] = Math.min(255, b * shade + 255 * spec);
    kind[i] = k;
  }

  // sample a parametric surface (u in [0,1], v in [-1,1]) with finite-difference normals
  const PB = new Float32Array(131 * 61 * 3);
  const T3 = [0, 0, 0], C6 = [0, 0, 0, 0, 0, 0];
  function surface(nu, nv, pos, col) {
    const sv = nv + 1;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      pos(i / nu, (j / nv) * 2 - 1, T3);
      const o = (i * sv + j) * 3;
      PB[o] = T3[0]; PB[o + 1] = T3[1]; PB[o + 2] = T3[2];
    }
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = (Math.max(i - 1, 0) * sv + j) * 3, b = (Math.min(i + 1, nu) * sv + j) * 3;
      const c = (i * sv + Math.max(j - 1, 0)) * 3, d = (i * sv + Math.min(j + 1, nv)) * 3;
      const ux = PB[b] - PB[a], uy = PB[b + 1] - PB[a + 1], uz = PB[b + 2] - PB[a + 2];
      const vx = PB[d] - PB[c], vy = PB[d + 1] - PB[c + 1], vz = PB[d + 2] - PB[c + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      col(i / nu, (j / nv) * 2 - 1, C6);
      const o = (i * sv + j) * 3;
      splat(PB[o], PB[o + 1], PB[o + 2], nx / l, ny / l, nz / l, C6, 1);
    }
  }

  function tube(fn, dfn, t1, radius, col) {
    const steps = 110;
    const c = [col[0], col[1], col[2], col[0] * 0.8, col[1] * 0.8, col[2] * 0.8];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * t1;
      const p = fn(t), tg = norm(dfn(t));
      const b1 = norm(cross(tg, [0, 0, 1])), b2 = cross(tg, b1);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const n = [b1[0] * ca + b2[0] * sa, b1[1] * ca + b2[1] * sa, b1[2] * ca + b2[2] * sa];
        splat(p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius, n[0], n[1], n[2], c, 1);
      }
    }
  }

  const quad = (p0, p1, p2) => [
    (t) => [0, 1, 2].map((k) => (1 - t) * (1 - t) * p0[k] + 2 * (1 - t) * t * p1[k] + t * t * p2[k]),
    (t) => [0, 1, 2].map((k) => 2 * (1 - t) * (p1[k] - p0[k]) + 2 * t * (p2[k] - p1[k])),
  ];

  function petalColor(u, v, open, p, o) {
    const av = Math.abs(v);
    let r = 246, g = 150, b = 186;                                   // soft pink
    const dm = (1 - smooth(0, 0.42, av)) * smooth(0.08, 0.35, u) * (1 - 0.5 * smooth(0.8, 1, u));
    r = lerp(r, 214, dm); g = lerp(g, 46, dm); b = lerp(b, 108, dm);  // deep pink midrib band
    const edge = smooth(0.55, 1, av) * 0.85;
    r = lerp(r, 255, edge); g = lerp(g, 236, edge); b = lerp(b, 244, edge); // white ruffled edge
    const th = 1 - smooth(0.04, 0.26, u);
    r = lerp(r, 238, th); g = lerp(g, 244, th); b = lerp(b, 208, th); // pale throat
    const ng = (1 - smooth(0.05, 0.18, av)) * (1 - smooth(0.12, 0.34, u));
    r = lerp(r, 175, ng); g = lerp(g, 215, ng); b = lerp(b, 95, ng);  // green nectar groove
    if (open > 0.3 && u > 0.1 && u < 0.62 && av < 0.8 &&
        hash(Math.floor(u * 46) + p * 31, Math.floor((v + 1) * 9)) < 0.16) {
      r = 150; g = 22; b = 62;                                        // freckles
    }
    const bt = (1 - open) * 0.55;
    o[0] = lerp(r, 190, bt); o[1] = lerp(g, 172, bt); o[2] = lerp(b, 130, bt);
    const e2 = smooth(0.5, 1, av);
    o[3] = lerp(lerp(236, 252, e2), 190, bt);                          // paler back side
    o[4] = lerp(lerp(150, 222, e2), 172, bt);
    o[5] = lerp(lerp(184, 234, e2), 130, bt);
  }

  const JITTER = [[1.0, 0.0], [0.95, 0.18], [1.04, -0.12], [0.97, 0.1], [1.03, -0.15], [0.94, 0.12]];
  const CF = [0, 0, 0, 0, 0, 0];

  function flower(center, axis, budAxis, phase, bud, open, scale, side) {
    if (bud <= 0) return;
    // buds point up; the head nods round to face out as it opens
    const turn = ease(open * 1.4);
    const a = norm([lerp(budAxis[0], axis[0], turn), lerp(budAxis[1], axis[1], turn), lerp(budAxis[2], axis[2], turn)]);
    const e1 = norm(cross([0, 1, 0], a));
    const e2 = cross(a, e1);
    // long slim bud that swells, then the petals lengthen as they part
    const L = scale * (0.12 + 0.58 * bud + 0.48 * open);

    for (let p = 0; p < 6; p++) {
      const inner = p % 2;
      const [lm, tw] = JITTER[p];
      const phi = phase + p * Math.PI / 3;
      const cph = Math.cos(phi), sph = Math.sin(phi);
      const er = [e1[0] * cph + e2[0] * sph, e1[1] * cph + e2[1] * sph, e1[2] * cph + e2[2] * sph];
      const et = [-e1[0] * sph + e2[0] * cph, -e1[1] * sph + e2[1] * cph, -e1[2] * sph + e2[2] * cph];
      // outer tepals split first, inner ones follow a beat later
      const po = ease(inner ? (open - 0.12) / 0.88 : open / 0.88);
      const th0 = lerp(1.36, 0.58, po), kc = lerp(-0.46, 1.95, po);
      const PL = L * lm * (inner ? 0.96 : 1);
      const Wm = (inner ? 0.29 : 0.2) * lerp(0.72, 1, po);
      const kk = kc * (inner ? 0.92 : 1.06);
      surface(80, 30, (u, v, o) => {
        const th = th0 - kk * u;
        let r, h;
        if (Math.abs(kk) < 1e-4) { r = PL * u * Math.cos(th0); h = PL * u * Math.sin(th0); }
        else { r = PL * (Math.sin(th0) - Math.sin(th)) / kk; h = PL * (Math.cos(th) - Math.cos(th0)) / kk; }
        const w = Wm * PL * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.85);
        const lat = v * w;
        const cup = 0.38 * w * v * v * (1 - 0.5 * po * u);
        const ruf = 0.05 * PL * po * Math.sin(u * 24 + p * 1.7 + v * 3) * Math.pow(Math.abs(v), 3) * Math.min(1, u * 2.5);
        const off = cup + ruf + tw * u * po * lat;
        const nr = -Math.sin(th), nh = Math.cos(th);
        const rr = 0.025 * PL + r + off * nr, hh = h + off * nh;
        o[0] = center[0] + er[0] * rr + a[0] * hh + et[0] * lat;
        o[1] = center[1] + er[1] * rr + a[1] * hh + et[1] * lat;
        o[2] = center[2] + er[2] * rr + a[2] * hh + et[2] * lat;
      }, (u, v, o) => petalColor(u, v, po, p, o));
    }

    // six declinate stamens sweeping to one side, plus the pistil
    const g = ease((open - 0.45) / 0.55);
    if (g <= 0) return;
    const ds = norm([
      e1[0] * Math.cos(side) + e2[0] * Math.sin(side),
      e1[1] * Math.cos(side) + e2[1] * Math.sin(side),
      e1[2] * Math.cos(side) + e2[2] * Math.sin(side),
    ]);
    for (let j = 0; j < 7; j++) {
      const pistil = j === 6;
      const phi = phase + Math.PI / 6 + j * Math.PI / 3;
      const er = [
        e1[0] * Math.cos(phi) + e2[0] * Math.sin(phi),
        e1[1] * Math.cos(phi) + e2[1] * Math.sin(phi),
        e1[2] * Math.cos(phi) + e2[2] * Math.sin(phi),
      ];
      const dir = pistil ? ds : norm([lerp(er[0], ds[0], 0.6), lerp(er[1], ds[1], 0.6), lerp(er[2], ds[2], 0.6)]);
      const len = L * (pistil ? 1.0 : 0.85) * g;
      const rise = pistil ? 0.38 : 0.5;
      const steps = Math.max(2, Math.ceil(len * S * 1.6));
      let tip = center;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        const out = 0.62 * s * len, up = (rise * s - 0.28 * s * s) * len + 0.03 * L;
        const pt = [0, 1, 2].map((k) => center[k] + dir[k] * out + a[k] * up);
        if (pistil) { CF[0] = lerp(225, 140, s); CF[1] = lerp(240, 196, s); CF[2] = lerp(190, 80, s); }
        else { CF[0] = lerp(240, 190, s); CF[1] = lerp(246, 218, s); CF[2] = lerp(215, 120, s); }
        splat(pt[0], pt[1], pt[2], 0, 0, 1, CF, 2);
        tip = pt;
      }
      if (pistil) {
        CF[0] = 110; CF[1] = 140; CF[2] = 55;
        for (let q = 0; q < 14; q++) {
          const an = q * 2.4;
          splat(tip[0] + Math.cos(an) * 0.03 * L, tip[1] + Math.sin(an) * 0.03 * L, tip[2], 0, 0, 1, CF, 2);
        }
      } else {
        const qd = norm(cross(dir, a));
        CF[0] = 178; CF[1] = 72; CF[2] = 40;
        for (let t = -1; t <= 1.001; t += 0.25) {
          splat(tip[0] + qd[0] * t * 0.07 * L, tip[1] + qd[1] * t * 0.07 * L, tip[2] + qd[2] * t * 0.07 * L, 0, 0, 1, CF, 3);
        }
      }
    }
  }

  function leaf(base, dir, len, wid, droop, fold, g) {
    if (g <= 0) return;
    const d = norm(dir);
    const s = norm(cross(d, [0, 0, 1]));
    const n = cross(s, d);
    const L = len * g, Wd = wid * g;
    surface(50, 18, (u, v, o) => {
      const w = Wd * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.65)), 0.9);
      const f = fold * Math.abs(v) * w;
      const dr = droop * u * u * L;
      o[0] = base[0] + d[0] * u * L + n[0] * f + s[0] * v * w;
      o[1] = base[1] + d[1] * u * L + n[1] * f + s[1] * v * w - dr;
      o[2] = base[2] + d[2] * u * L + n[2] * f + s[2] * v * w;
    }, (u, v, o) => {
      const av = Math.abs(v);
      const vein = av < 0.07 ? 1 : (Math.abs(Math.sin(v * 15)) < 0.18 ? 0.35 : 0);
      o[0] = lerp(lerp(34, 52, u), 125, vein * 0.6);
      o[1] = lerp(lerp(96, 120, u), 168, vein * 0.6);
      o[2] = lerp(lerp(44, 52, u), 96, vein * 0.6);
      o[3] = 92; o[4] = 132; o[5] = 84;
    });
  }

  // ---- scene layout (three blooms on one stem, like a stargazer spray) ----
  const [stem, dstem] = quad([-0.05, -2.25, -0.25], [-0.62, -0.7, -0.35], [-0.3, 0.25, -0.25]);
  const A = { c: [0.3, 1.0, 0.15], ax: [0.32, 0.42, 1], bax: [0.9, 0.6, 0.5], ph: 0.25, side: 0.6, sc: 1.32 };
  const Bf = { c: [0.05, -1.15, 0.22], ax: [0.14, 0.18, 1], bax: [0.75, 0.6, 0.35], ph: 0.6, side: -0.25, sc: 1.15 };
  const Cf = { c: [1.2, -0.3, 0.05], ax: [0.85, 0.15, 0.75], bax: [0.9, 0.75, 0.3], ph: 0.1, side: 0.9, sc: 0.9 };
  const baseOf = (f) => { const a = norm(f.ax); return [f.c[0] - a[0] * 0.06, f.c[1] - a[1] * 0.06, f.c[2] - a[2] * 0.06]; };
  const pA = quad(stem(1), [-0.05, 0.42, -0.2], baseOf(A));
  const sB = stem(0.55);
  const pB = quad(sB, [sB[0] + 0.15, sB[1] - 0.25, 0.0], baseOf(Bf));
  const sC = stem(0.72);
  const pC = quad(sC, [sC[0] + 0.6, sC[1] + 0.05, -0.3], baseOf(Cf));
  const LEAVES = [
    [0.78, [-1, 0.45, 0.35], 0.85, 0.2, 0.25, 0.35],
    [0.5, [-1, 0.1, 0.45], 0.95, 0.23, 0.3, 0.3],
    [0.3, [-0.85, -0.15, 0.5], 0.75, 0.2, 0.2, 0.3],
    [0.64, [1, 0.3, -0.7], 0.7, 0.18, 0.2, 0.3],
  ];
  const STEM_COL = [86, 140, 62];

  function compute(p, yaw, pitch) {
    cy = Math.cos(yaw); sy = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch);
    zbuf.fill(-Infinity); kind.fill(0);
    if (p >= 1 && cache) { replayCache(); return; }
    if (p >= 1) { REC = new Float32Array(13 * 40000); recN = 0; }
    // grow stem -> buds swell and sit closed -> petals part and fling wide open
    const stemG = ease(p / 0.22), leafG = ease((p - 0.08) / 0.22);
    const budA = ease((p - 0.14) / 0.22), openA = ease((p - 0.42) / 0.5);
    const budB = ease((p - 0.2) / 0.22), openB = ease((p - 0.5) / 0.48);
    const budC = ease((p - 0.24) / 0.22), openC = ease((p - 0.56) / 0.44);

    tube(stem, dstem, stemG, 0.04, STEM_COL);
    for (const [t, dir, len, wid, droop, fold] of LEAVES) {
      leaf(stem(t), dir, len, wid, droop, fold, leafG * clamp((stemG - t) / 0.15));
    }
    if (budA > 0) tube(pA[0], pA[1], Math.min(1, budA * 2.5), 0.028, STEM_COL);
    if (budB > 0) tube(pB[0], pB[1], Math.min(1, budB * 2.5), 0.028, STEM_COL);
    if (budC > 0) tube(pC[0], pC[1], Math.min(1, budC * 2.5), 0.026, STEM_COL);
    flower(A.c, A.ax, A.bax, A.ph, budA, openA, A.sc, A.side);
    flower(Bf.c, Bf.ax, Bf.bax, Bf.ph, budB, openB, Bf.sc, Bf.side);
    flower(Cf.c, Cf.ax, Cf.bax, Cf.ph, budC, openC, Cf.sc, Cf.side);
    if (REC) { cache = REC; cacheN = recN; REC = null; }
  }

  root.LilyScene = { W, H, ASPECT, R, G, B, kind, compute };
})(typeof window !== "undefined" ? window : globalThis);
