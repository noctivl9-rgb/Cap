/* Cap — humain 3D en temps réel (WebGL, sans bibliothèque).
 * Maillage et squelette MakeHuman (CC0) exportés de Blender par dev/blender/humain.py (mode export) : img/3d/humain-h|f.bin/.json.
 * - Gestes fluides : chaque répétition est échantillonnée (48 poses), l'appli interpole entre deux poses à chaque image (60 i/s).
 * - La caméra suit la personne (centre du corps lissé) et tourne doucement autour.
 * - Forme du corps (corpulence, muscle) et couleur de peau réglables : c'est ce que le scanner remplit.
 * CapHumain3D.creer({ exo, sexe: 'h'|'f', forme: { corpulence: -1..1, muscle: -1..1 }, peau: [r,g,b] | null, auto: true, vitesse })
 *   → { el, pret: Promise, avancer(n), changer(exo), forme(f), peau(c), arreter(), jouer() }
 * CapHumain3D.ok() : WebGL disponible. */
(function () {
  'use strict';
  const charges = {}, BASE = () => (window.CapHumain3D && window.CapHumain3D.base) || '';
  function charger(sexe) {
    if (!charges[sexe]) charges[sexe] = Promise.all([
      fetch(BASE() + 'img/3d/humain-' + sexe + '.json').then(r => { if (!r.ok) throw new Error('json'); return r.json(); }),
      fetch(BASE() + 'img/3d/humain-' + sexe + '.bin').then(r => { if (!r.ok) throw new Error('bin'); return r.arrayBuffer(); })
    ]).then(([t, b]) => decoder(t, b));
    return charges[sexe];
  }
  function decoder(t, buf) {
    const lire = nom => { const [o, n, f] = t.blocs[nom]; const C = { h: Int16Array, b: Int8Array, B: Uint8Array, H: Uint16Array }[f]; return new C(buf, o, n); };
    const k = 1 / t.echPos, pos = Float32Array.from(lire('pos'), v => v * k), nor = Float32Array.from(lire('nor'), v => v / 127);
    const os = Float32Array.from(lire('os')), poids = Float32Array.from(lire('poids'), v => v / 255), tri = new Uint16Array(lire('tri'));
    const formes = {}; t.formes.forEach(f => { formes[f] = Float32Array.from(lire('f_' + f), v => v * k); });
    const clips = {};
    const F = t.images, nb = t.os.length;
    Object.keys(t.clips).forEach(n => {
      const q = lire('c_' + n), d = new Float32Array(q.length); for (let i = 0; i < q.length; i++) d[i] = (i % 7) < 4 ? q[i] / 32767 : q[i] / t.echT;
      lisser(d, F, nb);
      const agres = (t.clips[n].agres || []).map(g => { if (!g.f) return g; const a = new Float32Array(F * 7); g.f.forEach((p, f) => a.set(p, f * 7)); lisser(a, F, 1); return Object.assign({}, g, { f: g.f.map((_, f) => Array.from(a.subarray(f * 7, f * 7 + 7))) }); });
      clips[n] = { d, agres };
    });
    return { t, pos, nor, os, poids, tri, formes, clips, nb, F };
  }
  // Mouvement sans à-coups : une pose isolée qui « saute » (bras ou jambe qui bascule sur une seule image) est remplacée
  // par la moyenne de ses voisines, puis toute la répétition est adoucie (filtre 1-2-1, deux passes, en boucle).
  // d : F images × nb éléments × 7 (rotation w,x,y,z + position).
  function lisser(d, F, nb) {
    const ang = (a, b) => { const c = Math.abs(d[a] * d[b] + d[a + 1] * d[b + 1] + d[a + 2] * d[b + 2] + d[a + 3] * d[b + 3]); return 2 * Math.acos(Math.min(1, c)) * 57.3; };
    const ix = (f, j) => ((((f % F) + F) % F) * nb + j) * 7;
    const melange = (src, f, j, poids) => { // somme pondérée des images voisines (signes des rotations alignés sur l'image f)
      const o = ix(f, j), r = [0, 0, 0, 0, 0, 0, 0];
      poids.forEach(([df, w]) => { const s = ix(f + df, j), sg = src[o] * src[s] + src[o + 1] * src[s + 1] + src[o + 2] * src[s + 2] + src[o + 3] * src[s + 3] < 0 ? -1 : 1; for (let k = 0; k < 7; k++) r[k] += src[s + k] * w * (k < 4 ? sg : 1); });
      const l = Math.hypot(r[0], r[1], r[2], r[3]) || 1; for (let k = 0; k < 4; k++) r[k] /= l; return r;
    };
    for (let j = 0; j < nb; j++) for (let f = 0; f < F; f++) {
      const a = ang(ix(f - 1, j), ix(f, j)), b = ang(ix(f, j), ix(f + 1, j)), c = ang(ix(f - 1, j), ix(f + 1, j));
      if (a + b > 2.5 * c + 4) d.set(melange(d, f, j, [[-1, 0.5], [1, 0.5]]), ix(f, j));
    }
    for (let passe = 0; passe < 2; passe++) {
      const src = d.slice();
      for (let j = 0; j < nb; j++) for (let f = 0; f < F; f++) d.set(melange(src, f, j, [[-1, 0.25], [0, 0.5], [1, 0.25]]), ix(f, j));
    }
  }

  // ---- petites maths (matrices colonne, comme WebGL)
  const persp = (fov, a, n, f) => { const s = 1 / Math.tan(fov / 2); return [s / a, 0, 0, 0, 0, s, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
  function regarder(e, c, u) {
    let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; const lz = Math.hypot(...z); z = z.map(v => v / lz);
    let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; const lx = Math.hypot(...x); x = x.map(v => v / lx);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1];
  }
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
  function mat4QTS(qwxyz, p, s) { // agrès : rotation (w,x,y,z), position, échelle
    const [w, x, y, z] = qwxyz;
    const r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
    return [r[0] * s[0], r[1] * s[0], r[2] * s[0], 0, r[3] * s[1], r[4] * s[1], r[5] * s[1], 0, r[6] * s[2], r[7] * s[2], r[8] * s[2], 0, p[0], p[1], p[2], 1];
  }

  const VS = `
attribute vec3 aP; attribute vec3 aN; attribute vec4 aJ; attribute vec4 aW;
uniform vec4 uQ[53]; uniform vec3 uT[53]; uniform mat4 uPV; uniform mat4 uM; uniform float uRigide;
varying vec3 vN; varying vec3 vW;
vec3 rq(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 p; vec3 n;
  if (uRigide > 0.5) { p = (uM * vec4(aP, 1.0)).xyz; n = normalize(mat3(uM) * aN); }
  else {
    p = vec3(0.0); n = vec3(0.0);
    int j0 = int(aJ.x + 0.5), j1 = int(aJ.y + 0.5), j2 = int(aJ.z + 0.5), j3 = int(aJ.w + 0.5);
    p += aW.x * (rq(uQ[j0], aP) + uT[j0]); n += aW.x * rq(uQ[j0], aN);
    p += aW.y * (rq(uQ[j1], aP) + uT[j1]); n += aW.y * rq(uQ[j1], aN);
    p += aW.z * (rq(uQ[j2], aP) + uT[j2]); n += aW.z * rq(uQ[j2], aN);
    p += aW.w * (rq(uQ[j3], aP) + uT[j3]); n += aW.w * rq(uQ[j3], aN);
  }
  vW = p; vN = n; gl_Position = uPV * vec4(p, 1.0);
}`;
  const FS = `
precision highp float;
varying vec3 vN; varying vec3 vW; uniform vec3 uCoul; uniform vec3 uOeil; uniform float uBrill; uniform float uOmbre; uniform vec3 uDroite; uniform vec3 uVersCam;
// Éclairage studio qui suit la caméra : lumière principale en haut à gauche, douce lumière d'appoint à droite,
// deux contre-jours derrière qui dessinent le contour, ciel/sol pour l'ambiance, puis rendu « film » (ACES).
void main() {
  vec3 N = normalize(vN), V = normalize(uOeil - vW), U = vec3(0.0, 0.0, 1.0), R = uDroite, C = uVersCam;
  vec3 Lk = normalize(-0.9 * R + 0.75 * U + 0.3 * C), Lf = normalize(0.7 * R + 0.0 * U + 0.7 * C);
  vec3 Lr1 = normalize(0.95 * R + 0.4 * U - 0.75 * C), Lr2 = normalize(-0.95 * R + 0.3 * U - 0.75 * C);
  float nk = dot(N, Lk), wrap = max((nk + 0.12) / 1.12, 0.0), df = max(dot(N, Lf), 0.0);
  float ao = mix(0.5, 1.0, smoothstep(0.0, 0.3, vW.z));
  vec3 amb = mix(vec3(0.2), vec3(0.42), 0.5 + 0.5 * N.z) * ao;
  vec3 col = uCoul * (amb + 1.05 * wrap + 0.3 * df);
  float nv = max(dot(N, V), 0.0), fr = pow(1.0 - nv, 3.0);
  float r1 = max(dot(N, Lr1), 0.0), r2 = max(dot(N, Lr2), 0.0);
  vec3 rim = (r1 * r1 * 0.9 + r2 * r2 * 0.6) * (0.05 + 1.6 * fr) * vec3(1.0);
  col += rim * mix(uCoul, vec3(0.6, 0.62, 1.0), 0.5);
  vec3 Hk = normalize(Lk + V), Hr = normalize(Lr1 + V);
  float hk = max(dot(N, Hk), 0.0), sp = pow(hk, 28.0) * 0.16 + pow(max(dot(N, Hr), 0.0), 30.0) * 0.12;
  col += vec3(0.75, 0.78, 1.0) * sp * uBrill;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;
  // ombre douce au sol : un disque transparent
  const VS_O = `attribute vec2 aP; uniform mat4 uPV; uniform vec3 uC; uniform vec2 uR; varying vec2 vU; void main() { vU = aP; gl_Position = uPV * vec4(uC.x + aP.x * uR.x, uC.y + aP.y * uR.y, 0.0, 1.0); }`;
  const FS_O = `precision mediump float; varying vec2 vU; uniform float uA; void main() { float d = length(vU); float f = smoothstep(1.0, 0.0, d); float a = uA * f * 0.9; gl_FragColor = vec4(vec3(0.3, 0.34, 0.48) * a * (1.0 - 0.55 * f * f), a); }`; // sol : halo gris bleuté discret, plus sombre au contact

  function prog(gl, vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), nm = a.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, nm.indexOf('[') < 0 && a.size > 1 ? nm + '[0]' : a.name); }
    return { p, u, a: nm => gl.getAttribLocation(p, nm) };
  }
  function cylindre(gl, seg) { // cylindre unité (rayon 1, hauteur 1, axe Z), avec couvercles
    const P = [], N = [], I = [];
    for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); P.push(c, s, -0.5, c, s, 0.5); N.push(c, s, 0, c, s, 0); }
    for (let i = 0; i < seg; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    [-0.5, 0.5].forEach(z => { const c0 = P.length / 3; P.push(0, 0, z); N.push(0, 0, Math.sign(z)); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; P.push(Math.cos(a), Math.sin(a), z); N.push(0, 0, Math.sign(z)); } for (let i = 0; i < seg; i++) I.push(c0, c0 + 1 + i, c0 + 2 + i); });
    const b = k => { const x = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, x); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(k), gl.STATIC_DRAW); return x; };
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    return { p: b(P), n: b(N), i: ib, nb: I.length };
  }

  function cube(gl) { // cube unité (-0.5 → 0.5), normales par face
    const P = [], N = [], I = [];
    [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].forEach(([ax, sg]) => {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, b = P.length / 3;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => { const q = [0, 0, 0], n = [0, 0, 0]; q[ax] = sg * 0.5; q[u] = a * 0.5; q[v] = c * 0.5; n[ax] = sg; P.push(...q); N.push(...n); });
      if (sg > 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    const bf = k => { const x = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, x); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(k), gl.STATIC_DRAW); return x; };
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    return { p: bf(P), n: bf(N), i: ib, nb: I.length };
  }
  // position + rotation (w,x,y,z) d'un agrès à l'image f0→f1 (a = fraction)
  function agPose(g, f0, f1, a, amp) {
    if (g.p) return g.p;
    const p0 = g.f[f0], p1 = g.f[f1], r = p0.map((v, i) => v * (1 - a) + p1[i] * a);
    if (amp !== undefined && amp < 0.999) for (let i = 0; i < 7; i++) r[i] = g.f[0][i] * (1 - amp) + r[i] * amp;
    const l = Math.hypot(r[3], r[4], r[5], r[6]) || 1;
    for (let i = 3; i < 7; i++) r[i] /= l; return r;
  }

  const ok = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl')); } catch (e) { return false; } };
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const BLEU = [0.034, 0.04, 0.52]; // couleurs en linéaire (le rendu repasse en sRGB)
  // angle de vue par exercice (3/4 face comme la vidéo) et durée d'une répétition (s)
  const AZ = { pompes: 66, tractions: 58, dips: 50, squat: 58, souleve_terre: 52, squat_barre: 52, developpe_couche: 70, developpe_militaire: 38, rowing: 68,
    fentes: 60, curl: 34, extension_triceps: 38, elevations_laterales: 18, pont_fessier: 70, crunch: 70, gainage: 66, mollets: 48, jumping_jacks: 16 };
  const DUREE = { gainage: 4.8, mollets: 1.9, jumping_jacks: 1.25, curl: 2.2, elevations_laterales: 2.4, crunch: 2.0 };

  function creer(o) {
    o = o || {};
    const cv = document.createElement('canvas'); cv.className = 'h3d'; cv.setAttribute('aria-hidden', 'true');
    let gl = null; try { gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    let exo = o.exo || 'pompes', D = null, raf = 0, actif = true, coul = o.peau || BLEU, frm = Object.assign({ corpulence: 0, muscle: 0 }, o.forme || {});
    let temps = 0, cibleT = 0, vit = o.vitesse || 1, dern = 0, pauseJusqua = 0, qual = o.niveau !== undefined ? o.niveau : 1, qualS = qual, amp = 1;
    const cam = { c: null, v: [0, 0, 0], r: 2 };
    let R = null; // ressources GPU
    const pret = (gl ? charger(o.sexe || 'h') : Promise.reject(new Error('webgl'))).then(d => { D = d; init(); return true; });

    function init() {
      R = { pr: prog(gl, VS, FS), po: prog(gl, VS_O, FS_O), cyl: cylindre(gl, 40), cube: cube(gl) };
      const mk = (data, dyn) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return b; };
      R.pos = mk(new Float32Array(D.pos.length), true); R.nor = mk(D.nor); R.os = mk(D.os); R.poids = mk(D.poids);
      R.tri = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.tri); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, D.tri, gl.STATIC_DRAW);
      R.disque = mk(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
      R.q = new Float32Array(D.nb * 4); R.t = new Float32Array(D.nb * 3);
      R.rq = D.t.repos.map(r => [-r[0], -r[1], -r[2], r[3]]); R.rt = D.t.repos.map(r => [r[4], r[5], r[6]]);
      R.iPel = D.t.os.indexOf('pelvis'); R.iCou = D.t.os.indexOf('neck_01'); R.iPg = D.t.os.indexOf('foot_l'); R.iPd = D.t.os.indexOf('foot_r'); R.iTete = D.t.os.indexOf('head');
      appliquerForme(); cadrer(true);
    }
    function appliquerForme() {
      if (!D) return;
      const p = new Float32Array(D.pos), c = Math.max(-1, Math.min(1, frm.corpulence)), m = Math.max(-1, Math.min(1, frm.muscle));
      const add = (f, w) => { if (!w) return; const d = D.formes[f]; for (let i = 0; i < p.length; i++) p[i] += d[i] * w; };
      add(c >= 0 ? 'gros' : 'mince', Math.abs(c) * 1.25); add(m >= 0 ? 'muscle' : 'fin', Math.abs(m));
      gl.bindBuffer(gl.ARRAY_BUFFER, R.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, p);
    }
    // pose interpolée au temps t (en images de la répétition)
    function poser(t) {
      const C = D.clips[exo], F = D.F, nb = D.nb, f0 = ((Math.floor(t) % F) + F) % F, f1 = (f0 + 1) % F, a = t - Math.floor(t), d = C.d;
      for (let j = 0; j < nb; j++) {
        const i0 = (f0 * nb + j) * 7, i1 = (f1 * nb + j) * 7;
        let s = d[i0] * d[i1] + d[i0 + 1] * d[i1 + 1] + d[i0 + 2] * d[i1 + 2] + d[i0 + 3] * d[i1 + 3] < 0 ? -1 : 1;
        let q = [0, 1, 2, 3].map(k => d[i0 + k] * (1 - a) + s * d[i1 + k] * a);
        let tp = [4, 5, 6].map(k => d[i0 + k] * (1 - a) + d[i1 + k] * a);
        if (amp < 0.999) { // mouvement partiel : on reste plus près de la position de départ
          const z = j * 7, sz = d[z] * q[0] + d[z + 1] * q[1] + d[z + 2] * q[2] + d[z + 3] * q[3] < 0 ? -1 : 1;
          q = q.map((v, k) => d[z + k] * sz * (1 - amp) + v * amp); tp = tp.map((v, k) => d[z + 4 + k] * (1 - amp) + v * amp);
        }
        const l = Math.hypot(...q); q = q.map(v => v / l);
        const qs = qmul(q, R.rq[j]), r = qrot(qs, R.rt[j]);
        R.q.set(qs, j * 4); R.t.set([tp[0] - r[0], tp[1] - r[1], tp[2] - r[2]], j * 3);
        if (j === R.iPel) R.pel = tp; else if (j === R.iCou) R.cou = tp; else if (j === R.iPg) R.pg = tp; else if (j === R.iPd) R.pd = tp; else if (j === R.iTete) R.tete = tp;
      }
      return { f0, f1, a };
    }
    // cadrage : taille fixe par exercice (pas d'effet de zoom), centre qui suit le corps
    function cadrer(net) {
      const C = D.clips[exo], F = D.F, nb = D.nb; let lo = [9, 9, 9], hi = [-9, -9, -9];
      for (let f = 0; f < F; f += 4) for (let j = 0; j < nb; j++) { const i = (f * nb + j) * 7; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], C.d[i + 4 + k]); hi[k] = Math.max(hi[k], C.d[i + 4 + k]); } }
      C.agres.forEach(g => { if (Math.max(...g.s) > 1.3) return; const r = g.t === 'b' ? Math.max(...g.s) / 2 : g.s[0]; (g.f || [g.p]).forEach(p => { for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a] - r); hi[a] = Math.max(hi[a], p[a] + r); } }); });
      cam.r = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.5 + 0.22;
      cam.boite = [lo, hi];
      cam.hz = (hi[2] - lo[2]) / 2 + 0.14; cam.hh = Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2 * 0.86 + 0.06; // demi-hauteur, demi-largeur vues de face
      // centre moyen du corps sur la répétition : la caméra suit l'écart à ce centre
      const iP = D.t.os.indexOf('pelvis'), iC = D.t.os.indexOf('neck_01'); let m = [0, 0, 0];
      for (let f = 0; f < F; f++) for (let k = 0; k < 3; k++) m[k] += (C.d[(f * nb + iP) * 7 + 4 + k] + C.d[(f * nb + iC) * 7 + 4 + k]) / 2 / F;
      cam.moy = m;
      if (net) cam.c = null;
    }
    function dessiner(now) {
      if (!D || !gl) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1), r = cv.getBoundingClientRect(), W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
      const ph = poser(temps), C = D.clips[exo];
      // la caméra suit le centre du corps (bassin + cou), avec un ressort
      const cible = [R.pel[0] * 0.4 + R.cou[0] * 0.3 + R.tete[0] * 0.3, R.pel[1] * 0.4 + R.cou[1] * 0.3 + R.tete[1] * 0.3, R.pel[2] * 0.45 + R.cou[2] * 0.25 + R.tete[2] * 0.3]; // corps + tête
      const b = cam.boite, mid = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2];
      const voulu = [0, 1, 2].map(k => mid[k] + (cible[k] - cam.moy[k]) * (k === 2 ? 0.4 : 0.8)); // la caméra accompagne le mouvement (moins en hauteur : la barre reste dans l'image)
      if (!cam.c) cam.c = voulu.slice();
      for (let k = 0; k < 3; k++) { cam.v[k] += (voulu[k] - cam.c[k]) * 0.02 - cam.v[k] * 0.2; cam.c[k] += cam.v[k]; }
      // la caméra tourne lentement autour de la personne (comme la vidéo : face, trois-quarts, profil) et monte un peu
      const orb = reduit() ? 0 : now / 1000;
      const az = (o.az !== undefined ? o.az : (AZ[exo] || 60)) * Math.PI / 180 + Math.sin(orb * 0.42) * 0.55, el = 0.13 + Math.sin(orb * 0.29 + 1) * 0.07, fov = 0.5;
      const tf = Math.tan(fov / 2), dist = Math.max(cam.hz / tf, cam.hh / (tf * W / H)) * 1.1; // le plus grand possible sans rien couper
      const oeil = [cam.c[0] + Math.sin(az) * Math.cos(el) * dist, cam.c[1] - Math.cos(az) * Math.cos(el) * dist, cam.c[2] + Math.sin(el) * dist];
      const P = persp(fov, W / H, 0.1, 30), V = regarder(oeil, cam.c, [0, 0, 1]);
      const PV = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += P[k * 4 + j] * V[i * 4 + k]; PV[i * 4 + j] = s; }
      // ombre au sol (plus pâle quand les pieds décollent)
      const pz = Math.min(R.pg[2], R.pd[2]), aOmbre = Math.max(0, 0.42 - pz * 0.9);
      if (aOmbre > 0.01) {
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(R.po.p); gl.uniformMatrix4fv(R.po.u.uPV, false, PV);
        const lo = cam.boite[0], hi = cam.boite[1];
        gl.uniform3f(R.po.u.uC, (R.pel[0] + (R.pg[0] + R.pd[0]) / 2) / 2, (R.pel[1] + (R.pg[1] + R.pd[1]) / 2) / 2, 0);
        gl.uniform2f(R.po.u.uR, Math.max(0.35, (hi[0] - lo[0]) * 0.6), Math.max(0.3, (hi[1] - lo[1]) * 0.6)); gl.uniform1f(R.po.u.uA, aOmbre);
        gl.bindBuffer(gl.ARRAY_BUFFER, R.disque); const ap = R.po.a('aP'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(ap); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      }
      const pr = R.pr, u = pr.u; gl.useProgram(pr.p);
      gl.uniformMatrix4fv(u.uPV, false, PV); gl.uniform3fv(u.uOeil, oeil); gl.uniform1f(u.uOmbre, 0); gl.uniform3f(u.uDroite, Math.cos(az), Math.sin(az), 0); gl.uniform3f(u.uVersCam, Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
      gl.uniform4fv(u.uQ, R.q); gl.uniform3fv(u.uT, R.t);
      const aP = pr.a('aP'), aN = pr.a('aN'), aJ = pr.a('aJ'), aW = pr.a('aW');
      const attr = (loc, buf, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
      // corps
      gl.uniform1f(u.uRigide, 0); gl.uniform3fv(u.uCoul, coul); gl.uniform1f(u.uBrill, coul === BLEU ? 1 : 0.35);
      attr(aP, R.pos, 3); attr(aN, R.nor, 3); attr(aJ, R.os, 4); attr(aW, R.poids, 4);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.tri); gl.drawElements(gl.TRIANGLES, D.tri.length, gl.UNSIGNED_SHORT, 0);
      // agrès (barres, disques), position interpolée
      if (C.agres.length) {
        gl.disableVertexAttribArray(aJ); gl.disableVertexAttribArray(aW); gl.vertexAttrib4f(aJ, 0, 0, 0, 0); gl.vertexAttrib4f(aW, 1, 0, 0, 0);
        gl.uniform1f(u.uRigide, 1); gl.uniform3fv(u.uCoul, coul === BLEU ? BLEU : [0.05, 0.052, 0.06]); gl.uniform1f(u.uBrill, 1);
        let geo = null;
        C.agres.forEach(g => {
          const G = g.t === 'b' ? R.cube : R.cyl;
          if (G !== geo) { geo = G; attr(aP, G.p, 3); attr(aN, G.n, 3); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.i); }
          const r = agPose(g, ph.f0, ph.f1, ph.a, amp);
          gl.uniformMatrix4fv(u.uM, false, new Float32Array(mat4QTS(r.slice(3), r, g.s))); gl.drawElements(gl.TRIANGLES, G.nb, gl.UNSIGNED_SHORT, 0);
        });
      }
      [aP, aN, aJ, aW].forEach(l => gl.disableVertexAttribArray(l));
    }
    function boucle(now) {
      raf = 0; if (!cv.isConnected || !actif) return;
      const dt = dern ? Math.min(50, now - dern) : 16; dern = now;
      if (D) {
        qualS += (qual - qualS) * Math.min(1, dt / 260);
        amp = qualS <= 0.001 ? 0.07 : 0.32 + 0.68 * Math.min(1, qualS);
        if (o.auto !== false && !reduit() && now > pauseJusqua) cibleT += dt / 1000 * (D.F / (DUREE[exo] || 2.3)) * vit * (qualS <= 0.001 ? 0.35 : 0.6 + 0.5 * Math.min(1, qualS));
        temps += (cibleT - temps) * Math.min(1, dt / 160); // l'humain suit la règle sous le doigt, en douceur
        dessiner(now);
      }
      raf = requestAnimationFrame(boucle);
    }
    const jouer = () => { actif = true; if (!raf) { dern = 0; raf = requestAnimationFrame(boucle); } };
    pret.then(jouer, () => {});
    return {
      el: cv, pret,
      avancer(n) { if (!D) return; cibleT += Math.max(-1, Math.min(1, n)) * D.F / 40; pauseJusqua = performance.now() + 250; },
      niveau(x) { qual = Math.max(0, Math.min(1.2, x)); },
      changer(n) { exo = n; temps = cibleT = 0; if (D) { cadrer(true); cam.v = [0, 0, 0]; } }, // caméra replacée d'un coup (le changement se fait caché par la transition)
      forme(f) { Object.assign(frm, f); if (D) appliquerForme(); },
      peau(c) { coul = c || BLEU; },
      arreter() { actif = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
      jouer
    };
  }
  window.CapHumain3D = { creer, ok, charger, CLIPS: Object.keys(AZ) };
})();
