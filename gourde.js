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
  // Rendus Blender (dev/blender/gourde.py) : gourde vide, pleine, et l'inscription de chaque capacité
  const IMG = 'img/gourde-', ETIQ = ['1,5L', '2L', '2,5L', '3L', '3,5L', '4L'];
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

    // Mode photo : gourde rendue dans Blender ; l'eau pleine est découpée sous la surface animée
    const photo = el('g', { class: 'gd-photo' }, svg);
    const imgVide = el('image', { href: IMG + 'vide.webp', x: 0, y: 0, width: 120, height: 250, preserveAspectRatio: 'none' }, photo);
    el('image', { href: IMG + 'pleine.webp', x: 0, y: 0, width: 120, height: 250, preserveAspectRatio: 'none', 'clip-path': 'url(#' + id + 'w)' }, el('g', {}, photo));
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
