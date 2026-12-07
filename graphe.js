/* Cap — graphique interactif (une ou plusieurs courbes), sans bibliothèque.
 * On glisse le doigt dessus : une ligne verticale suit le doigt, se cale sur le jour mesuré le plus proche, et l'en-tête
 * affiche la date et les valeurs de ce jour (comme l'appli Bourse d'Apple). Petite vibration à chaque jour franchi.
 * Plages : 7 jours, 30 jours, 90 jours, Tout. Pastilles pour afficher ou masquer chaque courbe.
 * Chaque courbe a sa propre échelle (unités différentes) ; seules les valeurs mesurées sont tracées, rien n'est inventé.
 * CapGraphe.creer({ series: [{ cle, nom, unite, couleur, dec, pts: [[ms, valeur], …] }], plage?: 1, hauteur?: 190, visibles?: [cles] }) → { el, maj(series) } */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg', JOUR = 864e5;
  const PLAGES = [['1S', 7], ['1M', 30], ['3M', 90], ['1A', 365], ['Tout', 0]];
  const el = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (parent) parent.appendChild(e); return e; };
  const div = (cls, txt) => { const d = document.createElement('div'); d.className = cls; if (txt !== undefined) d.textContent = txt; return d; };
  const fr = (v, dec) => Number(v).toLocaleString('fr-FR', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
  const jourDe = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); return d.getTime(); };
  const maj1 = x => x.charAt(0).toUpperCase() + x.slice(1);
  const dateLongue = t => maj1(new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
  const dateCourte = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

  // Courbe lisse qui passe par les points sans dépasser (Fritsch-Carlson)
  function chemin(xy) {
    const n = xy.length;
    if (n === 1) return 'M' + xy[0][0] + ' ' + xy[0][1];
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = xy[i + 1][0] - xy[i][0]; m[i] = dx[i] ? (xy[i + 1][1] - xy[i][1]) / dx[i] : 0; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    let d = 'M' + xy[0][0].toFixed(1) + ' ' + xy[0][1].toFixed(1);
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ' C' + (xy[i][0] + h).toFixed(1) + ' ' + (xy[i][1] + t[i] * h).toFixed(1) + ' ' + (xy[i + 1][0] - h).toFixed(1) + ' ' + (xy[i + 1][1] - t[i + 1] * h).toFixed(1) + ' ' + xy[i + 1][0].toFixed(1) + ' ' + xy[i + 1][1].toFixed(1);
    }
    return d;
  }

  function creer(o) {
    let series = o.series || [], ip = o.plage === undefined ? 1 : o.plage, H = o.hauteur || 190;
    // Une seule courbe à la fois (comme Revolut) : les pastilles changent de courbe, elles ne s'empilent pas
    let choix = (o.visibles && o.visibles[0]) || ((series.find(s => s.pts.length) || series[0] || {}).cle);
    const racine = div('gr');
    const tete = div('gr-tete'), teteD = div('gr-date'), teteV = div('gr-vals');
    tete.append(teteD, teteV);
    const zone = div('gr-zone');
    const svg = el('svg', { class: 'gr-svg', 'aria-hidden': 'true' }, zone);
    const grille = el('g', { class: 'gr-grille' }, svg), courbes = el('g', {}, svg), curseur = el('line', { class: 'gr-curseur', y1: 0 }, svg), points = el('g', {}, svg);
    const idc = 'grc' + Math.random().toString(36).slice(2, 8), clip = el('clipPath', { id: idc }, el('defs', {}, svg)), clipR = el('rect', { x: 0, y: -20, height: 999, width: 9999 }, clip);
    const axe = div('gr-axe'), vide = div('gr-vide', 'Pas encore assez de mesures sur cette période.');
    zone.append(axe, vide);
    const pastilles = div('gr-pastilles'), seg = div('gr-seg');
    const btnP = PLAGES.map((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = p[0]; b.addEventListener('click', () => { ip = i; dessiner(true); }); seg.appendChild(b); return b; });
    racine.append(pastilles, tete, zone, seg);
    const delta = div('gr-delta'); tete.insertBefore(delta, teteD);
    zone.setAttribute('role', 'img');

    let geo = null, jourSel = null;
    function visibles() { const s = series.find(x => x.cle === choix && x.pts.length) || series.find(x => x.pts.length); if (s) choix = s.cle; return s ? [s] : []; }
    function bornes() {
      const tous = visibles().flatMap(s => s.pts.map(p => p[0]));
      if (!tous.length) return null;
      const fin = jourDe(Math.max.apply(null, tous.concat(Date.now()))), n = PLAGES[ip][1];
      const debut = n ? fin - (n - 1) * JOUR : jourDe(Math.min.apply(null, tous));
      return { debut, fin: Math.max(fin, debut + JOUR) };
    }
    function pastillesMaj() {
      pastilles.textContent = '';
      if (series.length < 2) return;
      series.forEach(s => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'gr-pas' + (s.cle === choix ? ' on' : '') + (s.pts.length ? '' : ' vide');
        b.style.setProperty('--c', s.couleur); b.disabled = !s.pts.length;
        b.setAttribute('aria-pressed', String(s.cle === choix));
        b.innerHTML = '<i></i>'; b.append(s.nom);
        b.addEventListener('click', () => { if (s.cle === choix) return; choix = s.cle; pastillesMaj(); dessiner(true); });
        pastilles.appendChild(b);
      });
    }

    function dessiner(anime) {
      btnP.forEach((b, i) => b.classList.toggle('on', i === ip));
      const W = zone.clientWidth || 320, B = bornes();
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('height', H);
      grille.textContent = ''; courbes.textContent = ''; points.textContent = ''; axe.textContent = '';
      curseur.setAttribute('y2', H); curseur.style.opacity = 0;
      geo = null;
      const vis = visibles();
      const avec = B ? vis.map(s => ({ s, p: s.pts.filter(p => p[0] >= B.debut - JOUR / 2 && p[0] <= B.fin + JOUR / 2).sort((a, b) => a[0] - b[0]) })).filter(x => x.p.length) : [];
      vide.hidden = avec.some(x => x.p.length >= 2);
      if (!B || !avec.length) { entete(null); zone.setAttribute('aria-label', 'Aucune mesure'); return; }
      const X = t => 6 + (t - B.debut) / (B.fin - B.debut) * (W - 12);
      geo = { B, X, W, lignes: [] };
      avec.forEach(({ s, p }) => {
        const vs = p.map(q => q[1]), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs), pad = Math.max((hi - lo) * 0.18, Math.abs(hi) * 0.01, 0.5);
        const Y = v => 14 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (H - 28);
        const xy = p.map(q => [X(q[0]), Y(q[1])]);
        if (p.length >= 2) {
          const grad = 'gr-' + s.cle + Math.random().toString(36).slice(2, 7);
          const defs = el('defs', {}, courbes), lg = el('linearGradient', { id: grad, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
          el('stop', { offset: 0, 'stop-color': s.couleur, 'stop-opacity': .3 }, lg); el('stop', { offset: 1, 'stop-color': s.couleur, 'stop-opacity': 0 }, lg);
          const d = chemin(xy);
          el('path', { d: d + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + H + ' L' + xy[0][0].toFixed(1) + ' ' + H + ' Z', fill: 'url(#' + grad + ')', class: 'gr-aire', 'clip-path': 'url(#' + idc + ')' }, courbes);
          if (!geo.lignes.length) el('line', { x1: 0, x2: W, y1: xy[0][1].toFixed(1), y2: xy[0][1].toFixed(1), class: 'gr-depart' }, grille); // repère : valeur de début de période
          el('path', { d, class: 'gr-ligne gr-terne' + (geo.lignes.length ? ' sec' : ''), stroke: s.couleur }, courbes); // partie après le doigt, atténuée
          const ln = el('path', { d, class: 'gr-ligne' + (geo.lignes.length ? ' sec' : ''), stroke: s.couleur, 'clip-path': 'url(#' + idc + ')' }, courbes);
          if (anime && !reduit()) { const L = ln.getTotalLength ? ln.getTotalLength() : 600; ln.style.strokeDasharray = L; ln.style.strokeDashoffset = L; ln.getBoundingClientRect(); ln.style.transition = 'stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)'; ln.style.strokeDashoffset = 0; }
        }
        const fin = xy[xy.length - 1];
        el('circle', { cx: fin[0].toFixed(1), cy: fin[1].toFixed(1), r: 3.6, fill: s.couleur, class: 'gr-fin' }, courbes);
        const pt = el('g', { class: 'gr-pt' }, points); el('circle', { r: 11, fill: s.couleur, opacity: .22 }, pt); el('circle', { r: 5, fill: s.couleur, stroke: '#1c1c1e', 'stroke-width': 2 }, pt); pt.style.opacity = 0;
        geo.lignes.push({ s, p, Y, pt });
      });
      // dates en bas : début, milieu, fin
      [B.debut, (B.debut + B.fin) / 2, B.fin].forEach((t, i) => { const sp = document.createElement('span'); sp.textContent = dateCourte(t); sp.style.left = (X(t) / W * 100) + '%'; sp.className = i === 0 ? 'g' : i === 2 ? 'd' : ''; axe.appendChild(sp); });
      zone.setAttribute('aria-label', avec.map(x => x.s.nom + ' : ' + fr(x.p[x.p.length - 1][1], x.s.dec) + ' ' + x.s.unite + ' (' + dateCourte(x.p[x.p.length - 1][0]) + ')').join(', '));
      jourSel = null; entete(null);
    }

    // En-tête (façon Revolut) : grosse valeur de la courbe principale, variation colorée depuis le début de la période,
    // date ; en glissant, tout suit le jour touché. Les autres courbes en petit dessous.
    function entete(t) {
      teteV.textContent = ''; delta.textContent = ''; delta.className = 'gr-delta';
      tete.querySelectorAll(':scope > .gr-v').forEach(x => x.remove()); // l'ancienne valeur ne reste pas au-dessus
      const plage = PLAGES[ip][1] ? ({ 7: 'Cette semaine', 30: 'Ce mois-ci', 90: '3 derniers mois', 365: 'Cette année' })[PLAGES[ip][1]] : 'Depuis le début';
      if (!geo) { teteD.textContent = plage; return; }
      teteD.textContent = t === null ? plage : dateLongue(t);
      geo.lignes.forEach((L, i) => {
        const q = t === null ? L.p[L.p.length - 1] : L.p.find(x => jourDe(x[0]) === t);
        const b = div('gr-v' + (i ? '' : ' prin')); b.style.setProperty('--c', L.s.couleur);
        const v = div('gr-n', q ? fr(q[1], L.s.dec) : '—'), u = document.createElement('small'); u.textContent = ' ' + L.s.unite; v.appendChild(u);
        b.append(v);
        if (i) b.appendChild(div('gr-k', L.s.nom));
        else if (q && L.p.length >= 2 && q !== L.p[0]) {
          const dv = q[1] - L.p[0][1], pc = L.p[0][1] ? dv / L.p[0][1] * 100 : 0;
          const bon = L.s.bon === 'baisse' ? dv < 0 : L.s.bon === 'hausse' ? dv > 0 : null;
          delta.textContent = (dv > 0 ? '▲ ' : dv < 0 ? '▼ ' : '') + fr(Math.abs(dv), L.s.dec) + ' ' + L.s.unite + ' · ' + fr(Math.abs(pc), 1) + ' %';
          delta.className = 'gr-delta ' + (Math.abs(dv) < Math.pow(10, -L.s.dec) ? '' : bon === null ? 'neutre' : bon ? 'bon' : 'mauvais');
        }
        teteV.appendChild(b);
      });
      const pr = teteV.firstChild; if (pr) tete.insertBefore(pr, delta);
    }

    // Glisser le doigt : calage sur le jour mesuré le plus proche
    function toucher(e) {
      if (!geo) return;
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * geo.W;
      let best = null, bd = 1e9;
      geo.lignes.forEach(L => L.p.forEach(q => { const d = Math.abs(geo.X(q[0]) - x); if (d < bd) { bd = d; best = jourDe(q[0]); } }));
      if (best === null) return;
      if (best !== jourSel) { jourSel = best; try { if (navigator.vibrate) navigator.vibrate(3); } catch (er) {} }
      const cx = geo.X(best);
      curseur.setAttribute('x1', cx); curseur.setAttribute('x2', cx); curseur.style.opacity = 1; clipR.setAttribute('width', cx.toFixed(1));
      geo.lignes.forEach(L => { const q = L.p.find(z => jourDe(z[0]) === best); if (q) { L.pt.setAttribute('transform', 'translate(' + geo.X(q[0]).toFixed(1) + ' ' + L.Y(q[1]).toFixed(1) + ')'); L.pt.style.opacity = 1; } else L.pt.style.opacity = 0; });
      racine.classList.add('gr-actif');
      entete(best);
    }
    function lacher() { jourSel = null; curseur.style.opacity = 0; clipR.setAttribute('width', 9999); if (geo) geo.lignes.forEach(L => { L.pt.style.opacity = 0; }); racine.classList.remove('gr-actif'); entete(null); }
    zone.addEventListener('pointerdown', e => { zone.setPointerCapture && zone.setPointerCapture(e.pointerId); toucher(e); });
    zone.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) toucher(e); });
    zone.addEventListener('pointerup', lacher); zone.addEventListener('pointercancel', lacher); zone.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') lacher(); });

    const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    let premier = true;
    let largeurVue = 0, rafR = 0;
    const ro = window.ResizeObserver ? new ResizeObserver(() => {
      if (rafR) return;
      rafR = requestAnimationFrame(() => { rafR = 0; const w = zone.clientWidth; if (w && w !== largeurVue) { largeurVue = w; dessiner(premier); premier = false; } });
    }) : null;
    if (ro) ro.observe(zone); else setTimeout(() => dessiner(true), 50);
    pastillesMaj();
    return { el: racine, maj(s) { series = s; pastillesMaj(); dessiner(true); } };
  }
  window.CapGraphe = { creer, chemin };
})();
