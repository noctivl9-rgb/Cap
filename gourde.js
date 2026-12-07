/* Cap — gourde animée (d'après « Gourde animée », useprocess.xyz ; dessin et code propres à Cap) :
 * verre noir, anse et bouchon en métal, capacité écrite en grand ; l'eau monte sur un ressort quand on ajoute un verre,
 * sa surface ondule puis se calme, des bulles remontent, et la surface reste à l'horizontale quand on incline
 * le téléphone (ou suit le doigt). Le chiffre vu à travers l'eau devient bleu et se décale légèrement (réfraction).
 * Une seule gourde par page, réutilisée d'un affichage à l'autre pour que l'animation ne reparte pas de zéro. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const el = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (parent) parent.appendChild(e); return e; };
  // Silhouette intérieure de la gourde (épaule arrondie, fond arrondi) — viewBox 120 × 250
  const CORPS = 'M44 62 C44 74 16 80 15 102 L15 226 Q15 238 27 238 L93 238 Q105 238 105 226 L105 102 C104 80 76 74 76 62 Z';
  const HAUT = 70, BAS = 238, G = 10, D = 110, N = 28;
  // Rendus Blender (dev/blender/gourde.py) : une image par niveau d'eau (NIV images de vide à plein,
  // perspective, eau et verre réels) et l'inscription de chaque capacité, posée par-dessus
  const IMG = 'img/gourde-', NIV = 33, ETIQ = ['1,5L', '2L', '2,5L', '3L', '3,5L', '4L'];
  const cheminImg = k => IMG + String(k).padStart(2, '0') + '.webp';
  let precharge = false;
  // Surface de l'eau dans chaque image (calculée depuis la caméra du rendu) : [centre v, demi-largeur u, demi-hauteur v]
  const SURF = [[0.9138,0.3065,0.0411],[0.8953,0.3332,0.0437],[0.8764,0.3383,0.0433],[0.8575,0.3386,0.0423],[0.8385,0.3389,0.0413],[0.8194,0.3392,0.0403],[0.8004,0.3395,0.0393],[0.7813,0.3398,0.0383],[0.7622,0.3401,0.0373],[0.743,0.3405,0.0362],[0.7238,0.3408,0.0352],[0.7045,0.3411,0.0342],[0.6853,0.3414,0.0331],[0.666,0.3417,0.0321],[0.6466,0.3421,0.031],[0.6272,0.3424,0.03],[0.6078,0.3427,0.0289],[0.5883,0.343,0.0279],[0.5688,0.3433,0.0268],[0.5493,0.3437,0.0257],[0.5297,0.344,0.0246],[0.5101,0.3443,0.0236],[0.4905,0.3446,0.0225],[0.4708,0.345,0.0214],[0.4511,0.3453,0.0203],[0.4313,0.3456,0.0192],[0.4116,0.3459,0.0181],[0.3917,0.3413,0.0168],[0.3718,0.3272,0.015],[0.3517,0.3018,0.0129],[0.3317,0.264,0.0104],[0.3116,0.2153,0.0078],[0.2915,0.1638,0.0054]];

  // ---------------------------------------------------------------- Surface vivante (WebGL, shader maison)
  // Les images rendues servent de textures ; autour de la surface, le shader décale les pixels selon des vagues
  // (après un ajout) et selon l'inclinaison du téléphone (la surface reste horizontale), avec une légère dispersion
  // des couleurs (réfraction). Sans WebGL, les images s'affichent telles quelles.
  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const FS = [
    'precision mediump float;varying vec2 v;uniform sampler2D tA,tB;uniform float m,t,amp,tilt;uniform vec3 S;',
    'vec4 lire(vec2 u){return mix(texture2D(tA,u),texture2D(tB,u),m);}',
    'void main(){',
    ' float dx=(v.x-.5)/max(S.y,.02);',
    ' float bande=S.z+.035, dy=(v.y-S.x)/bande;',
    ' float f=exp(-dy*dy*1.4)*smoothstep(1.05,.8,abs(dx));',
    ' float w=amp*(.6*sin(dx*4.6+t*6.3)+.4*sin(dx*10.7-t*8.9))+tilt*dx*S.y;',
    ' vec2 u=v+vec2(0.,w*f);',
    ' float ab=abs(w*f)*.18;',
    ' vec4 c=lire(u); c.r=lire(u+vec2(0.,ab)).r; c.b=lire(u-vec2(0.,ab)).b;',
    ' gl_FragColor=c;}'
  ].join('\n');
  function surfaceVivante(cnv) {
    let gl = null;
    try { gl = cnv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false }); } catch (e) { gl = null; }
    if (!gl) return null;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return gl.getShaderParameter(x, gl.COMPILE_STATUS) ? x : null; };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const ap = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['tA', 'tB', 'm', 't', 'amp', 'tilt', 'S'].forEach(k => { U[k] = gl.getUniformLocation(pr, k); });
    gl.uniform1i(U.tA, 0); gl.uniform1i(U.tB, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const tex = {}, imgs = {};
    function texture(k) {   // textures créées à la demande, gardées en mémoire (au plus 33 petites images)
      if (tex[k]) return tex[k];
      let im = imgs[k];
      if (!im) { im = imgs[k] = new Image(); im.onload = () => { ok.pret = true; }; im.src = cheminImg(k); }
      if (!im.complete || !im.naturalWidth) return null;
      const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      return (tex[k] = tx);
    }
    const ok = {
      pret: false,
      // v : niveau (0 à 1) ; amp : amplitude des vagues ; tilt : pente de la surface ; t : temps
      dessiner(v, amp, tilt, t) {
        const w = cnv.clientWidth, h = cnv.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
        if (!w) return false;
        if (cnv.width !== Math.round(w * dpr)) { cnv.width = Math.round(w * dpr); cnv.height = Math.round(h * dpr); }
        const p = Math.max(0, Math.min(NIV - 1, v * (NIV - 1))), k = Math.min(NIV - 2, Math.floor(p)), m = p - k;
        const a = texture(k), b = texture(k + 1);
        if (!a || !b) return false;
        const s0 = SURF[k], s1 = SURF[k + 1];
        gl.viewport(0, 0, cnv.width, cnv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b);
        gl.uniform1f(U.m, m); gl.uniform1f(U.t, t); gl.uniform1f(U.amp, v > 0.01 ? amp : 0); gl.uniform1f(U.tilt, v > 0.01 ? tilt : 0);
        gl.uniform3f(U.S, s0[0] + (s1[0] - s0[0]) * m, s0[1] + (s1[1] - s0[1]) * m, s0[2] + (s1[2] - s0[2]) * m);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return true;
      }
    };
    for (let k = 0; k < NIV; k++) texture(k);
    return ok;
  }
  let uid = 0;

  // Inclinaison partagée : gyroscope si disponible sans autorisation, sinon le doigt
  let incl = null, doigt = 0, doigtT = 0;
  window.addEventListener('deviceorientation', e => { if (e.gamma !== null && e.gamma !== undefined) incl = Math.max(-35, Math.min(35, e.gamma)); }, { passive: true });
  window.addEventListener('pointermove', e => { doigt = (e.clientX / Math.max(1, innerWidth) - 0.5) * 2; doigtT = performance.now(); }, { passive: true });

  function creer(o) {
    const id = 'gd' + (++uid);
    const svg = el('svg', { viewBox: '0 0 120 250', class: 'gd-svg', 'aria-hidden': 'true' });
    const defs = el('defs', {}, svg);
    const lg = (gid, stops, x2, y2) => { const g = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: x2 === undefined ? 1 : x2, y2: y2 || 0 }, defs); stops.forEach(s => el('stop', { offset: s[0], 'stop-color': s[1], 'stop-opacity': s[2] === undefined ? 1 : s[2] }, g)); return g; };
    lg(id + 'm', [[0, '#5c5e64'], [.18, '#f4f4f6'], [.34, '#a7a9ae'], [.52, '#ffffff'], [.7, '#8b8d93'], [.86, '#e6e6ea'], [1, '#55575c']]);
    lg(id + 'v', [[0, '#050506'], [.5, '#0d0d10'], [1, '#040405']]);
    lg(id + 'e', [[0, '#3a6bff'], [.45, '#1d44dc'], [1, '#0a1c86']], 0, 1);
    lg(id + 'r', [[0, '#ffffff', .34], [1, '#ffffff', 0]]);
    lg(id + 't', [[0, '#ffffff'], [.48, '#e9e9ee'], [.55, '#9a9ca3'], [.62, '#d6d7dc'], [1, '#ffffff']], 0, 1);
    const clipC = el('clipPath', { id: id + 'c' }, defs); el('path', { d: CORPS }, clipC);
    const clipE = el('clipPath', { id: id + 'w' }, defs); const eauClip = el('path', { d: '' }, clipE);

    // Mode photo : deux images de niveaux voisins, fondues l'une dans l'autre selon le niveau exact
    const photo = el('g', { class: 'gd-photo' }, svg);
    const imgA = el('image', { href: cheminImg(0), x: 0, y: 0, width: 120, height: 250, preserveAspectRatio: 'none' }, photo);
    const imgB = el('image', { href: cheminImg(1), x: 0, y: 0, width: 120, height: 250, preserveAspectRatio: 'none', opacity: 0 }, photo);
    const imgVide = imgA;
    if (!precharge) { precharge = true; for (let k = 0; k < NIV; k++) { const im = new Image(); im.src = cheminImg(k); } }
    let kA = 0, kB = 1;
    function poserNiveau(v) {
      const p = Math.max(0, Math.min(NIV - 1, v * (NIV - 1))), k = Math.min(NIV - 2, Math.floor(p));
      if (k !== kA) { kA = k; imgA.setAttribute('href', cheminImg(k)); }
      if (k + 1 !== kB) { kB = k + 1; imgB.setAttribute('href', cheminImg(k + 1)); }
      imgB.setAttribute('opacity', (p - k).toFixed(3));
    }
    const vec = el('g', { class: 'gd-vec' }, svg);
    // Anse et bouchon
    el('path', { d: 'M46 31 L46 16 Q46 5 57 5 L63 5 Q74 5 74 16 L74 31', fill: 'none', stroke: 'url(#' + id + 'm)', 'stroke-width': 6.5, 'stroke-linecap': 'round' }, vec);
    el('rect', { x: 39, y: 28, width: 42, height: 24, rx: 5, fill: 'url(#' + id + 'm)' }, vec);
    for (let x = 43; x <= 77; x += 4) el('line', { x1: x, y1: 31, x2: x, y2: 49, stroke: '#000', 'stroke-opacity': .22, 'stroke-width': 1 }, vec);
    el('rect', { x: 42, y: 51, width: 36, height: 12, rx: 2, fill: '#151518' }, vec);
    // Verre
    el('path', { d: CORPS, fill: 'url(#' + id + 'v)', stroke: '#2b2c31', 'stroke-width': 1.4 }, vec);
    const dedans = el('g', { 'clip-path': 'url(#' + id + 'c)' }, svg);
    const txt = (fill, extra) => el('text', Object.assign({ x: 60, y: 168, 'text-anchor': 'middle', 'font-size': 44, 'font-weight': 800, 'letter-spacing': -2, fill, 'font-family': '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter Cap", Arial, sans-serif' }, extra || {}), dedans);
    const etiquette = txt('url(#' + id + 't)');
    const eau = el('path', { d: '', fill: 'url(#' + id + 'e)', class: 'gd-vec' }, dedans);
    const bulles = el('g', {}, dedans);
    const sousEau = el('g', { 'clip-path': 'url(#' + id + 'w)', class: 'gd-vec' }, dedans);
    const etiquetteEau = txt('#8fb4ff', { 'fill-opacity': .55, x: 61.5 });
    sousEau.appendChild(etiquetteEau);
    const surface = el('path', { d: '', fill: 'none', stroke: '#9fc0ff', 'stroke-opacity': .85, 'stroke-width': 1.3 }, dedans);
    // Reflets du verre et gouttes de condensation, par-dessus l'eau (dessin de secours)
    const reflets = el('g', { class: 'gd-vec' }, dedans);
    el('rect', { x: 19, y: 92, width: 6, height: 138, rx: 3, fill: 'url(#' + id + 'r)' }, reflets);
    el('rect', { x: 96, y: 100, width: 3, height: 124, rx: 1.5, fill: '#fff', 'fill-opacity': .08 }, reflets);
    [[30, 118, 1.1], [84, 132, .9], [72, 196, 1.2], [38, 210, .8], [90, 214, 1], [52, 104, .7], [27, 160, .9], [80, 160, .7], [64, 226, .8]].forEach(g => el('circle', { cx: g[0], cy: g[1], r: g[2], fill: '#fff', 'fill-opacity': .38 }, reflets));
    // Inscription rendue (« 2L »…) par-dessus l'eau : elle est imprimée sur la face avant du verre
    const imgEtiq = el('image', { x: 0, y: 0, width: 120, height: 250, preserveAspectRatio: 'none', class: 'gd-etiq' }, svg);
    let modePhoto = true;
    const mode = v => { modePhoto = v; svg.classList.toggle('gd-en-photo', v); libelle(); };
    imgVide.addEventListener('error', () => mode(false));

    // État physique
    let cap = o.capacite || 2000, ml = o.volume || 0;
    const niv = v => Math.max(0, Math.min(1, v / cap));
    let n = niv(ml), nv = 0, a = .6, phase = 0, pente = 0, penteV = 0, raf = 0, avant = 0, t = 0;
    const lesBulles = [];
    const libelle = () => {
      const l = Math.round(cap / 500) / 2, s = String(l).replace('.', ',') + 'L', rendu = ETIQ.indexOf(s) >= 0;
      etiquette.textContent = s; etiquetteEau.textContent = s;
      if (rendu) imgEtiq.setAttribute('href', IMG + 'etiquette-' + s.replace(',', '-').toLowerCase() + '.webp');
      imgEtiq.style.display = modePhoto && rendu ? '' : 'none';
      etiquette.style.display = modePhoto && rendu ? 'none' : '';
    };
    mode(true);

    function dessiner() {
      const y0 = BAS - n * (BAS - HAUT);
      let d = '', s = '';
      for (let i = 0; i <= N; i++) {
        const x = G + (D - G) * i / N, u = (x - 60) / 50;
        const y = y0 + pente * u * 14 + a * Math.sin(u * 3.2 + phase) + a * .45 * Math.sin(u * 7.1 - phase * 1.6);
        d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      }
      s = d;
      d += 'L' + D + ' 250 L' + G + ' 250 Z';
      eau.setAttribute('d', d); eauClip.setAttribute('d', d); surface.setAttribute('d', s);
      surface.style.opacity = n > 0.005 ? '' : '0';
      // le niveau suit le ressort ; après un ajout, il oscille un peu (a) avant de se poser
      if (modePhoto) {
        const nn = n + a * 0.0016 * Math.sin(phase * 2.2);
        // WebGL prêt : la toile remplace les images ; sinon les deux images fondues
        const gli = vivant && vivant.dessiner(nn, Math.min(0.03, Math.max(0, a - 0.5) * 0.0028), Math.max(-0.5, Math.min(0.5, pente)) * 0.22, t);
        racine.classList.toggle('gd-vivant', !!gli);
        if (!gli) poserNiveau(nn);
      }
      lesBulles.forEach(b => { b.c.setAttribute('cy', b.y.toFixed(1)); b.c.setAttribute('cx', (b.x + Math.sin(b.y / 9 + b.p) * 1.4).toFixed(1)); });
    }
    function image(now) {
      raf = 0;
      if (!svg.isConnected) return;
      const dt = Math.min(0.05, (now - (avant || now)) / 1000); avant = now; t += dt;
      // ressort du niveau (raideur 60, amortissement 9) et des vagues
      const cible = niv(ml);
      nv += (-60 * (n - cible) - 9 * nv) * dt; n += nv * dt;
      a += ((Math.abs(nv) * 40 + .55) - a) * Math.min(1, dt * 1.6);
      phase += dt * (2.4 + a * .5);
      // surface à l'horizontale : la gourde penche avec le téléphone, l'eau compense (avec un peu de retard)
      const recent = now - doigtT < 2500;
      const ang = incl !== null ? -incl / 35 : recent ? -doigt * .5 : Math.sin(t * .7) * .06;
      penteV += (-26 * (pente - ang) - 5 * penteV) * dt; pente += penteV * dt;
      for (let i = lesBulles.length - 1; i >= 0; i--) {
        const b = lesBulles[i]; b.y -= b.v * dt; b.v += 30 * dt;
        if (b.y < BAS - n * (BAS - HAUT) + 3) { b.c.remove(); lesBulles.splice(i, 1); }
      }
      dessiner();
      raf = requestAnimationFrame(image);
    }
    const lancer = () => { if (reduit()) { n = niv(ml); a = 0; pente = 0; lesBulles.forEach(b => b.c.remove()); lesBulles.length = 0; dessiner(); return; } if (!raf) { avant = 0; raf = requestAnimationFrame(image); } };

    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'gd-goutte';
    btn.setAttribute('aria-label', o.libelleAjout || 'Ajouter un verre d’eau');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2s6.2 6.6 6.2 11.2a6.2 6.2 0 0 1-12.4 0C5.8 9.8 12 3.2 12 3.2z"/></svg>';
    btn.addEventListener('click', () => { api.ajouter(o.pas || 250); if (o.onAjout) o.onAjout(); });
    const racine = document.createElement('div');
    racine.className = 'gd';
    racine.setAttribute('role', 'img');
    racine.append(svg, btn);
    const cnv = document.createElement('canvas'); cnv.className = 'gd-gl'; cnv.setAttribute('aria-hidden', 'true');
    racine.insertBefore(cnv, svg); // sous le SVG : l'inscription « 2L » reste nette, par-dessus l'eau
    const vivant = surfaceVivante(cnv);
    if (!vivant) cnv.remove();

    const api = {
      el: racine,
      // Nouvelle valeur venue des données (après enregistrement ou changement de jour)
      regler(v, c) { if (c && c !== cap) { cap = c; libelle(); } ml = v; racine.setAttribute('aria-label', 'Gourde : ' + (Math.round(ml / 10) / 100).toString().replace('.', ',') + ' L sur ' + (cap / 1000).toString().replace('.', ',') + ' L'); lancer(); },
      // Ajout immédiat (le toucher anime tout de suite, l'enregistrement suit)
      ajouter(pas) {
        ml += pas; nv += .9; a = Math.max(a, 5);
        for (let i = 0; i < 9; i++) { const b = { x: 24 + Math.random() * 72, y: BAS - 4 - Math.random() * 18, v: 20 + Math.random() * 30, p: Math.random() * 6, c: el('circle', { r: (.8 + Math.random() * 1.8).toFixed(1), fill: '#cfe0ff', 'fill-opacity': .55 }, bulles) }; lesBulles.push(b); }
        btn.animate && btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(.82)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
        if (window.CapSon) window.CapSon.jouer('selection');
        lancer();
      }
    };
    api.regler(ml, cap);
    dessiner();
    return api;
  }
  window.CapGourde = { creer };
})();
