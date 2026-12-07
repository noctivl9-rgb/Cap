/* Cap — gourde animée (d'après « Gourde animée », useprocess.xyz ; dessin et code propres à Cap).
 * Gourde en verre noir rendue dans Blender (dev/blender/gourde.py, image img/gourde-noire.webp) ; l'eau est calculée
 * en direct par un shader WebGL maison : bleu vif qui fonce vers le fond, face supérieure claire, surface qui penche et
 * ballotte après chaque ajout, inscription (« 2L ») vue à travers l'eau en bleu clair et déformée (réfraction),
 * lueurs mouvantes, reflets du verre par-dessus. La surface reste à l'horizontale quand on incline le téléphone.
 * Sans WebGL : la gourde dessinée en SVG (même physique). Une seule gourde par page, réutilisée d'un affichage à l'autre. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const el = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (parent) parent.appendChild(e); return e; };
  // Silhouette intérieure de la gourde (bouteille fine, épaule ronde, fond arrondi) — viewBox 120 × 250, même tracé que le rendu Blender
  const CORPS = 'M44.5 40 C44.5 55 23.5 52 23.5 74 L23.5 227 Q23.5 236.5 33 236.5 L87 236.5 Q96.5 236.5 96.5 227 L96.5 74 C96.5 52 75.5 55 75.5 40 Z';
  const HAUT = 58, BAS = 237, G = 10, D = 110, N = 28, PENTE = 22;
  const BASE = 'img/gourde-noire.webp';
  const POLICE = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter Cap", Arial, sans-serif';
  let uid = 0;
  const taille = s => s.length <= 2 ? 44 : 30;   // « 2L » en grand, « 2,5L » plus petit pour tenir dans la bouteille

  // Inclinaison partagée : gyroscope si disponible sans autorisation, sinon le doigt
  let incl = null, doigt = 0, doigtT = 0;
  window.addEventListener('deviceorientation', e => { if (e.gamma !== null && e.gamma !== undefined) incl = Math.max(-35, Math.min(35, e.gamma)); }, { passive: true });
  window.addEventListener('pointermove', e => { doigt = (e.clientX / Math.max(1, innerWidth) - 0.5) * 2; doigtT = performance.now(); }, { passive: true });

  // ---------------------------------------------------------------- Eau en shader (WebGL)
  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;
varying vec2 v;
uniform sampler2D tB, tM;          // tB : gourde noire rendue ; tM : r = intérieur du verre, g = inscription
uniform float y0, pe, a, ph, t, ple, aa;
float surf(float X){ float u=(X-60.)/50.; return y0+pe*u*${PENTE}.+a*.55*sin(u*2.1+ph)+a*.18*sin(u*6.3-ph*1.6); }
void main(){
  vec4 base=texture2D(tB,v); vec4 m=texture2D(tM,v);
  float X=v.x*120., Y=v.y*250.;
  float s=surf(X), d=Y-s, ins=m.r, on=step(.001,ple);
  float eau=smoothstep(-aa,aa,d)*ins*on;
  // corps de l'eau : bleu vif sous la surface, nuit vers le fond, ombré sur les bords du cylindre
  float pr=clamp(d/(${BAS}.-s+1.),0.,1.);
  vec3 c=mix(vec3(.26,.52,.84),vec3(.04,.13,.30),pow(pr,.8));
  float sx=(X-60.)/38.;
  c*=1.-.42*sx*sx;
  c+=vec3(.08,.16,.26)*exp(-pow((X-29.)/5.,2.));
  // lueurs mouvantes (lumière réfractée par la surface)
  float ca=sin(X*.085+t*.9+sin(Y*.05-t*.6)*1.6)*sin(Y*.07-t*.7+sin(X*.06+t*.4)*1.6);
  c+=vec3(.10,.22,.40)*smoothstep(.2,1.,ca)*(1.-pr)*.45;
  // inscription vue à travers l'eau : bleu clair, déformée et qui ondule
  vec2 w=vec2(sin(Y*.15+t*2.)*2.4+sin(Y*.047-t*1.2)*1.8, sin(X*.13+t*1.6)*1.7+a*.5*sin(X*.2+ph))/vec2(120.,250.);
  float lb=texture2D(tM,v+w).g;
  c=mix(c,vec3(.58,.74,.92),lb*.7);
  // face supérieure (vue un peu de dessus) : bande claire juste au-dessus de la ligne, plus large quand ça penche
  float ep=3.2+abs(pe)*5.+a*.35;
  float face=(smoothstep(-ep,-ep+1.2,d)-smoothstep(-aa,aa,d))*ins*on;
  float lisere=exp(-d*d/.9)*ins*on;
  vec3 col=base.rgb;
  float al=max(base.a,ins);
  // inscription hors de l'eau : argent brossé
  float le=m.g*(1.-eau)*(1.-face);
  col=mix(col,mix(vec3(.90,.90,.92),vec3(.74,.75,.78),clamp((Y-136.)/36.,0.,1.)),le*.95);
  col=mix(col,mix(c,base.rgb,.16),eau);
  col=mix(col,mix(vec3(.38,.60,.86),vec3(.66,.80,.95),clamp(-d/ep,0.,1.)),face*.85);
  col+=vec3(.75,.86,1.)*lisere*.45;
  // reflets du verre (rendus dans Blender) par-dessus l'eau
  col+=max(base.rgb-.1,0.)*1.3*eau;
  gl_FragColor=vec4(col*al,al);
}`;
  function eauVivante(cnv) {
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
    const U = {}; ['tB', 'tM', 'y0', 'pe', 'a', 'ph', 't', 'ple', 'aa'].forEach(k => { U[k] = gl.getUniformLocation(pr, k); });
    gl.uniform1i(U.tB, 0); gl.uniform1i(U.tM, 1);
    const tex = (src, premult) => {
      const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premult);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return tx;
    };
    // Masque : intérieur du verre (rouge) et inscription (vert), dessinés au même cadrage que le rendu
    const mc = document.createElement('canvas'); mc.width = 240; mc.height = 500;
    const ctx = mc.getContext('2d');
    let tM = null, tB = null, libelleTex = '';
    function masque(txt) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 240, 500); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 240, 500); ctx.scale(2, 2);
      ctx.fillStyle = '#ff0000'; ctx.fill(new Path2D(CORPS));
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#00ff00';
      ctx.font = '800 ' + taille(txt) + 'px ' + POLICE; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '-2px';
      ctx.fillText(txt, 60, 168);
      ctx.globalCompositeOperation = 'source-over';
      if (tM) gl.deleteTexture(tM);
      tM = tex(mc, false); libelleTex = txt;
    }
    const img = new Image();
    img.onload = () => { tB = tex(img, true); };
    img.src = BASE;
    return {
      dessiner(o) {
        const w = cnv.clientWidth, h = cnv.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
        if (!w || !tB) return false;
        if (o.libelle !== libelleTex) masque(o.libelle);
        if (cnv.width !== Math.round(w * dpr)) { cnv.width = Math.round(w * dpr); cnv.height = Math.round(h * dpr); }
        gl.viewport(0, 0, cnv.width, cnv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tB); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tM);
        gl.uniform1f(U.y0, o.y0); gl.uniform1f(U.pe, o.pente); gl.uniform1f(U.a, o.a); gl.uniform1f(U.ph, o.phase);
        gl.uniform1f(U.t, o.t); gl.uniform1f(U.ple, o.n > 0.004 ? 1 : 0); gl.uniform1f(U.aa, 250 / cnv.height * 0.9);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return true;
      }
    };
  }

  function creer(o) {
    const id = 'gd' + (++uid);
    const svg = el('svg', { viewBox: '0 0 120 250', class: 'gd-svg', 'aria-hidden': 'true' });
    const defs = el('defs', {}, svg);
    const lg = (gid, stops, x2, y2) => { const g = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: x2 === undefined ? 1 : x2, y2: y2 || 0 }, defs); stops.forEach(s => el('stop', { offset: s[0], 'stop-color': s[1], 'stop-opacity': s[2] === undefined ? 1 : s[2] }, g)); return g; };
    lg(id + 'm', [[0, '#5c5e64'], [.18, '#f4f4f6'], [.34, '#a7a9ae'], [.52, '#ffffff'], [.7, '#8b8d93'], [.86, '#e6e6ea'], [1, '#55575c']]);
    lg(id + 'v', [[0, '#050506'], [.5, '#0d0d10'], [1, '#040405']]);
    lg(id + 'e', [[0, '#4a86d6'], [.45, '#2a5fae'], [1, '#0f2c5e']], 0, 1);
    lg(id + 'r', [[0, '#ffffff', .34], [1, '#ffffff', 0]]);
    lg(id + 't', [[0, '#ffffff'], [.48, '#e9e9ee'], [.55, '#9a9ca3'], [.62, '#d6d7dc'], [1, '#ffffff']], 0, 1);
    const clipC = el('clipPath', { id: id + 'c' }, defs); el('path', { d: CORPS }, clipC);
    const clipE = el('clipPath', { id: id + 'w' }, defs); const eauClip = el('path', { d: '' }, clipE);

    // Dessin de secours (sans WebGL) : anse, bouchon, verre, eau, reflets
    const vec = el('g', { class: 'gd-vec' }, svg);
    el('path', { d: 'M47 18 L47 10 Q47 3.5 54 3.5 L66 3.5 Q73 3.5 73 10 L73 18', fill: 'none', stroke: '#c9ccd3', 'stroke-opacity': .55, 'stroke-width': 6, 'stroke-linecap': 'round' }, vec);
    el('rect', { x: 38, y: 16, width: 44, height: 21, rx: 4, fill: 'url(#' + id + 'm)', 'fill-opacity': .5 }, vec);
    for (let x = 42; x <= 78; x += 4) el('line', { x1: x, y1: 18, x2: x, y2: 35, stroke: '#000', 'stroke-opacity': .22, 'stroke-width': 1 }, vec);
    el('path', { d: CORPS, fill: 'url(#' + id + 'v)', stroke: '#2b2c31', 'stroke-width': 1.4 }, vec);
    const dedans = el('g', { 'clip-path': 'url(#' + id + 'c)' }, svg);
    const vecIn = el('g', { class: 'gd-vec' }, dedans);
    const txt = (fill, extra, parent) => el('text', Object.assign({ x: 60, y: 168, 'text-anchor': 'middle', 'font-size': 44, 'font-weight': 800, 'letter-spacing': -2, fill, 'font-family': POLICE }, extra || {}), parent);
    const etiquette = txt('url(#' + id + 't)', null, vecIn);
    const eau = el('path', { d: '', fill: 'url(#' + id + 'e)' }, vecIn);
    const sousEau = el('g', { 'clip-path': 'url(#' + id + 'w)' }, vecIn);
    const etiquetteEau = txt('#8fb4ff', { 'fill-opacity': .55, x: 61.5 }, sousEau);
    const surface = el('path', { d: '', fill: 'none', stroke: '#9fc0ff', 'stroke-opacity': .85, 'stroke-width': 1.3 }, vecIn);
    el('rect', { x: 28, y: 76, width: 4, height: 152, rx: 2, fill: 'url(#' + id + 'r)' }, vecIn);
    el('rect', { x: 89, y: 80, width: 2.5, height: 144, rx: 1.2, fill: '#fff', 'fill-opacity': .08 }, vecIn);
    [[30, 118, 1.1], [84, 132, .9], [72, 196, 1.2], [38, 210, .8], [90, 214, 1], [52, 104, .7], [27, 160, .9], [80, 160, .7], [64, 226, .8]].forEach(g => el('circle', { cx: g[0], cy: g[1], r: g[2], fill: '#fff', 'fill-opacity': .38 }, vecIn));
    // Bulles (les deux modes) : sous la surface, par-dessus l'eau du shader
    const bulles = el('g', { 'clip-path': 'url(#' + id + 'w)' }, dedans);

    // État physique
    let cap = o.capacite || 2000, ml = o.volume || 0, sens = 1;
    const niv = v => Math.max(0, Math.min(1, v / cap));
    let n = niv(ml), nv = 0, a = .6, phase = 0, pente = 0, penteV = 0, raf = 0, avant = 0, t = 0;
    const lesBulles = [];
    let texte = '';
    const libelle = () => { const l = Math.round(cap / 500) / 2; texte = String(l).replace('.', ',') + 'L'; etiquette.textContent = texte; etiquetteEau.textContent = texte; etiquette.setAttribute('font-size', taille(texte)); etiquetteEau.setAttribute('font-size', taille(texte)); };
    libelle();

    function dessiner() {
      const y0 = BAS - n * (BAS - HAUT);
      let d = '', s = '';
      for (let i = 0; i <= N; i++) {
        const x = G + (D - G) * i / N, u = (x - 60) / 50;
        const y = y0 + pente * u * PENTE + a * .55 * Math.sin(u * 2.1 + phase) + a * .18 * Math.sin(u * 6.3 - phase * 1.6);
        d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      }
      s = d;
      d += 'L' + D + ' 250 L' + G + ' 250 Z';
      eau.setAttribute('d', d); eauClip.setAttribute('d', d); surface.setAttribute('d', s);
      surface.style.opacity = n > 0.005 ? '' : '0';
      const gli = vivant && vivant.dessiner({ y0, pente, a, phase, t, n, libelle: texte });
      racine.classList.toggle('gd-vivant', !!gli);
      lesBulles.forEach(b => { b.c.setAttribute('cy', b.y.toFixed(1)); b.c.setAttribute('cx', (b.x + Math.sin(b.y / 9 + b.p) * 1.4).toFixed(1)); });
    }
    function image(now) {
      raf = 0;
      if (!svg.isConnected) return;
      const dt = Math.min(0.05, (now - (avant || now)) / 1000); avant = now; t += dt;
      // ressort du niveau (raideur 60, amortissement 9) et des vagues
      const cible = niv(ml);
      nv += (-60 * (n - cible) - 9 * nv) * dt; n += nv * dt;
      a += ((Math.abs(nv) * 22 + .35) - a) * Math.min(1, dt * 1.6);
      phase += dt * (2.4 + a * .5);
      // surface à l'horizontale : la gourde penche avec le téléphone, l'eau compense ; après un ajout elle ballotte
      const recent = now - doigtT < 2500;
      const ang = incl !== null ? -incl / 35 : recent ? -doigt * .5 : Math.sin(t * .7) * .05;
      penteV += (-24 * (pente - ang) - 2.6 * penteV) * dt; pente += penteV * dt;
      pente = Math.max(-1.1, Math.min(1.1, pente));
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
    const cnv = document.createElement('canvas'); cnv.className = 'gd-gl'; cnv.setAttribute('aria-hidden', 'true');
    racine.append(cnv, svg, btn);
    const vivant = eauVivante(cnv);
    if (!vivant) cnv.remove();

    const api = {
      el: racine,
      // Nouvelle valeur venue des données (après enregistrement ou changement de jour)
      regler(v, c) { if (c && c !== cap) { cap = c; libelle(); } ml = v; racine.setAttribute('aria-label', 'Gourde : ' + (Math.round(ml / 10) / 100).toString().replace('.', ',') + ' L sur ' + (cap / 1000).toString().replace('.', ',') + ' L'); lancer(); },
      // Ajout immédiat (le toucher anime tout de suite, l'enregistrement suit) : l'eau monte, ballotte d'un côté puis de l'autre
      ajouter(pas) {
        ml += pas; nv += .9; a = Math.max(a, 2.2); penteV += sens * 7; sens = -sens;
        for (let i = 0; i < 9; i++) { const b = { x: 28 + Math.random() * 64, y: BAS - 4 - Math.random() * 18, v: 20 + Math.random() * 30, p: Math.random() * 6, c: el('circle', { r: (.8 + Math.random() * 1.8).toFixed(1), fill: '#cfe0ff', 'fill-opacity': .55 }, bulles) }; lesBulles.push(b); }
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
