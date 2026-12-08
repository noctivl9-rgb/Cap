/* Cap — « Tes progrès ».
 * Inspirée de la vidéo de référence, à la manière de Cap : avant / maintenant (photos du visage), score vers l'objectif,
 * périodes Semaine / Mois / Tout, une carte par mesure avec sa tendance, calendrier du mois.
 * Uniquement des mesures enregistrées : une journée sans donnée n'est pas tracée. */
(function () {
  'use strict';
  const U = () => window.CapUI, E = () => window.CapEngine;
  const ms = id => new Date(id + 'T12:00').getTime();

  // Pour le poids, « bien » dépend de l'objectif : perdre → baisse en vert, prendre → hausse en vert
  function sens() { const o = ((U().S || {}).profil || {}).objectif || ''; return /perdre|seche|sèche|mincir/.test(o) ? 'baisse' : /prendre|masse/.test(o) ? 'hausse' : null; }

  function series() {
    const S = U().S, J = S.journaux || {};
    const poids = (S.pesees || []).filter(r => r && r.date && typeof r.poids === 'number').map(r => [ms(r.date), r.poids]);
    const kcal = [], eau = [], act = [];
    Object.keys(J).forEach(id => {
      const j = J[id] || {};
      if ((j.items || []).length) { const k = E().totaux(j.items).k; if (k > 0) kcal.push([ms(id), Math.round(k)]); }
      if (j.eauMl > 0) eau.push([ms(id), j.eauMl / 1000]);
    });
    const min = {};
    Object.keys(J).forEach(id => (J[id].activites || []).forEach(a => { if (a && a.min > 0) min[id] = (min[id] || 0) + a.min; }));
    (S.seances || []).forEach(l => { if (l.date && l.dureeMin > 0) min[l.date] = (min[l.date] || 0) + l.dureeMin; });
    Object.keys(min).forEach(id => act.push([ms(id), min[id]]));
    return [
      { cle: 'poids', nom: 'Poids', unite: 'kg', couleur: '#f5f5f7', dec: 1, pts: poids, bon: sens() },
      { cle: 'kcal', nom: 'Calories', unite: 'kcal', couleur: '#ff9f0a', dec: 0, pts: kcal },
      { cle: 'eau', nom: 'Eau', unite: 'L', couleur: '#64d2ff', dec: 1, pts: eau },
      { cle: 'act', nom: 'Activité', unite: 'min', couleur: '#30d158', dec: 0, pts: act }
    ].concat(window.CapSante ? window.CapSante.series() : []);
  }

  // ---------------------------------------------------------------- Petits graphiques en SVG (aucune valeur inventée)
  const JOUR = 864e5;
  const moyenne = l => l.length ? l.reduce((a, q) => a + q[1], 0) / l.length : null;
  function courbe(pts, o) {
    const W = o.w, H = o.h, t0 = o.t0, t1 = o.t1, c = o.couleur, id = 'pg3g' + Math.random().toString(36).slice(2, 7);
    if (!pts.length) return '';
    let lo = Math.min(...pts.map(q => q[1])), hi = Math.max(...pts.map(q => q[1]));
    if (hi - lo < 1e-9) { lo -= 1; hi += 1; } const m = (hi - lo) * 0.18; lo -= m; hi += m;
    const X = t => (pts.length === 1 ? W / 2 : (t - t0) / Math.max(1, t1 - t0) * W), Y = v => H - (v - lo) / (hi - lo) * H;
    const P = pts.map(q => [X(q[0]), Y(q[1])]);
    let d = 'M' + P[0][0].toFixed(1) + ' ' + P[0][1].toFixed(1);
    for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], mx = (a[0] + b[0]) / 2; d += ' C' + mx.toFixed(1) + ' ' + a[1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + b[1].toFixed(1) + ' ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1); }
    const aire = d + ' L' + P[P.length - 1][0].toFixed(1) + ' ' + H + ' L' + P[0][0].toFixed(1) + ' ' + H + ' Z';
    const der = P[P.length - 1];
    let grille = '';
    if (o.axes) for (let k = 0; k <= 2; k++) { const y = (H * k / 2).toFixed(1); grille += '<line x1="0" x2="' + W + '" y1="' + y + '" y2="' + y + '" stroke="rgba(255,255,255,.06)" stroke-dasharray="2 4"/>'; }
    const points = o.points ? P.map(q => '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="2" fill="' + c + '" opacity=".75"/>').join('') : '';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".32"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' + grille +
      '<path d="' + aire + '" fill="url(#' + id + ')"/><path class="pg3-trait" d="' + d + '" fill="none" stroke="' + c + '" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' + points +
      '<circle cx="' + der[0].toFixed(1) + '" cy="' + der[1].toFixed(1) + '" r="4.5" fill="#000" stroke="' + c + '" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  }
  const PERIODES = [['Semaine', 7], ['Mois', 30], ['Tout', 0]];

  function ouvrir() {
    const ui = U(), h = ui.h, icon = ui.icon, S = ui.S, p = S.profil || {};
    const scr = h('div', { class: 'pg2 pg3', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tes progrès' });
    const fermer = () => { document.removeEventListener('keydown', esc); scr.classList.add('sort'); setTimeout(() => scr.remove(), 380); };
    const esc = e => { if (e.key === 'Escape') { const cal = scr.querySelector('.pg3-cal'); if (cal) cal.remove(); else fermer(); } };
    const ser = series(), maintenant = Date.now();
    const dateFr = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '');

    // Avant / maintenant : premières et dernières photos du visage (si au moins deux)
    const P = window.CapPhotos, vis = P && P.liste ? P.liste().filter(x => x.categorie === 'visage') : [];
    let duo;
    if (vis.length >= 2) {
      const av = vis[vis.length - 1], ap = vis[0], carte = (x, t) => h('figure', { class: 'pg3-ph' }, P.img(x, 'pg3-img'), h('figcaption', null, h('b', null, t), h('span', null, ui.fmtD(x.date))));
      duo = h('section', { class: 'pg3-duo' }, carte(av, 'Début'), h('span', { class: 'pg3-fl', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' }), carte(ap, 'Maintenant'));
    } else if (window.CapVisage) {
      duo = h('button', { class: 'pg3-vide press', type: 'button', onclick: () => window.CapVisage.ouvrir() }, h('span', { class: 'pg3-vide-i' }, icon('camera')),
        h('span', null, h('b', null, vis.length ? 'Ajoute une 2e photo' : 'Ta photo de départ'), h('small', null, vis.length ? 'Pour voir ton avant / maintenant.' : 'Une photo guidée du visage, gardée sur ton appareil.')), icon('chev'));
    }

    // Score : progression vers l'objectif de poids (départ → cible), seulement avec des pesées
    const pz = ser[0].pts.slice().sort((a, b) => a[0] - b[0]);
    const cible = p.objectif && p.objectif !== 'maintenir' && p.cible ? p.cible : null;
    let pct = null;
    if (pz.length) {
      const dep = p.poids && Math.abs(p.poids - (cible || p.poids)) > Math.abs(pz[0][1] - (cible || pz[0][1])) ? p.poids : pz[0][1], act = pz[pz.length - 1][1];
      if (cible && dep !== cible) pct = Math.max(0, Math.min(100, Math.round((dep - act) / (dep - cible) * 100)));
    }
    const grosN = h('b', { class: 'pg3-pct num' }, pct === null ? '—' : '0');
    const phrase = h('p', { class: 'pg3-phr' });
    const pills = h('div', { class: 'pg3-pills', role: 'tablist', 'aria-label': 'Période' });
    const zoneG = h('div', { class: 'pg3-g' }), axeY = h('div', { class: 'pg3-ay' }), axeX = h('div', { class: 'pg3-ax' });
    const score = h('section', { class: 'pg3-score' }, h('div', { class: 'pg3-l' }, grosN, pct === null ? null : h('span', { class: 'pg3-u' }, '%')),
      h('p', { class: 'pg3-k' }, cible ? 'Vers ton objectif de poids' : 'Ton poids'), phrase, pills, h('div', { class: 'pg3-gw' }, zoneG, axeY), axeX);
    const cartes = h('div', { class: 'pg3-cartes' });

    let per = 30;
    function dessiner() {
      const t0 = per ? maintenant - per * JOUR : Math.min(...ser.flatMap(x => x.pts.map(q => q[0])).concat([maintenant - 7 * JOUR]));
      const dans = s => s.pts.filter(q => q[0] >= t0).sort((a, b) => a[0] - b[0]);
      const avant = s => per ? s.pts.filter(q => q[0] >= t0 - per * JOUR && q[0] < t0) : [];
      // Courbe principale : le poids, sinon la première mesure qui a des points
      const prin = [ser[0]].concat(ser.slice(1)).find(x => dans(x).length) || ser[0], pp = dans(prin);
      phrase.textContent = '';
      if (prin.cle === 'poids' && pp.length >= 2) {
        const dv = Math.round((pp[pp.length - 1][1] - pp[0][1]) * 10) / 10, bon = prin.bon === 'baisse' ? dv < 0 : prin.bon === 'hausse' ? dv > 0 : null;
        phrase.append(Math.abs(dv) < 0.05 ? 'Même poids sur cette période.' : (dv < 0 ? 'Tu as perdu ' : 'Tu as pris '), Math.abs(dv) < 0.05 ? '' : h('em', { class: bon === null ? '' : bon ? 'bon' : 'moins' }, ui.fr(Math.abs(dv), 1) + ' kg'), Math.abs(dv) < 0.05 ? '' : ' sur cette période.');
      } else phrase.textContent = pp.length ? prin.nom + ' : ' + pp.length + ' mesure' + (pp.length > 1 ? 's' : '') + ' sur cette période.' : 'Rien de noté sur cette période.';
      zoneG.innerHTML = pp.length ? courbe(pp, { w: 300, h: 150, t0, t1: maintenant, couleur: prin.cle === 'poids' ? '#e9e9ee' : prin.couleur, axes: true, points: pp.length < 40 }) : '<p class="pg3-rien">Pas encore de mesure</p>';
      axeY.textContent = ''; axeX.textContent = '';
      if (pp.length) {
        const v = pp.map(q => q[1]), lo = Math.min(...v), hi = Math.max(...v), f = x => ui.fr(Math.round(x * Math.pow(10, prin.dec)) / Math.pow(10, prin.dec), prin.dec);
        [hi, (hi + lo) / 2, lo].forEach(x => axeY.append(h('span', null, f(x))));
        for (let k = 0; k < 5; k++) axeX.append(h('span', null, dateFr(t0 + (maintenant - t0) * k / 4)));
      }
      // Une carte par mesure (hors courbe principale) : moyenne, tendance vs période précédente, courbe
      cartes.textContent = '';
      ser.filter(x => x !== prin && dans(x).length).forEach(x => {
        const l = dans(x), m = moyenne(l), mp = moyenne(avant(x)), f = v => ui.fr(Math.round(v * Math.pow(10, x.dec)) / Math.pow(10, x.dec), x.dec);
        let tag = per ? 'NOUVEAU' : 'DEPUIS LE DÉBUT', pied = per ? 'Pas de mesure sur la période précédente.' : l.length + ' jour' + (l.length > 1 ? 's' : '') + ' notés depuis le début.';
        if (mp) { const d = (m - mp) / mp * 100; tag = Math.abs(d) < 3 ? 'STABLE' : d > 0 ? 'EN HAUSSE' : 'EN BAISSE'; pied = 'Évolution : ' + (d >= 0 ? '+' : '−') + ui.fr(Math.abs(Math.round(d))) + ' % vs période précédente'; }
        cartes.append(h('section', { class: 'pg3-m', style: '--c:' + x.couleur },
          h('div', { class: 'pg3-mh' }, h('span', { class: 'pg3-mn' }, h('i'), x.nom), h('span', { class: 'pg3-tag' }, tag)),
          h('p', { class: 'pg3-mv num' }, f(m), h('small', null, ' ' + x.unite + ' / jour en moyenne')),
          h('div', { class: 'pg3-mg', html: courbe(l, { w: 300, h: 70, t0, t1: maintenant, couleur: x.couleur, points: l.length < 40 }) }),
          h('p', { class: 'pg3-mp' }, pied)));
      });
      if (!cartes.children.length) cartes.append(h('p', { class: 'pg3-rien seul' }, 'Note tes repas, ton eau ou tes séances : chaque mesure aura sa carte ici.'));
      [].forEach.call(pills.children, b => { const on = Number(b.dataset.j) === per; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    }
    PERIODES.forEach(([t, j]) => pills.append(h('button', { class: 'pg3-pill', type: 'button', role: 'tab', 'data-j': String(j), onclick: () => { per = j; dessiner(); } }, t)));
    dessiner();

    const visage = window.CapVisage && vis.length >= 2 ? h('button', { class: 'pg2-visage press', type: 'button', onclick: () => window.CapVisage.ouvrir() },
      h('span', { class: 'pg2-vi' }, icon('camera')), h('span', { class: 'pg2-vt' }, h('b', null, 'Nouvelle photo du visage'), h('small', null, 'Pour mettre à jour ton avant / maintenant')), icon('chev')) : null;

    scr.append(h('header', { class: 'pg3-barre' }, h('h1', null, 'Tes progrès'),
      h('button', { class: 'pg3-rond press', type: 'button', 'aria-label': 'Calendrier', onclick: () => calendrier(scr), html: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 10h15M8.5 3.5v4M15.5 3.5v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="9" cy="14.5" r="1.3" fill="currentColor"/><circle cx="13" cy="14.5" r="1.3" fill="currentColor"/></svg>' }),
      h('button', { class: 'pg3-rond press', type: 'button', 'aria-label': 'Fermer', onclick: fermer, html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' })),
      h('div', { class: 'pg3-corps' }, duo, score, cartes, visage));
    document.body.appendChild(scr); document.addEventListener('keydown', esc);
    if (pct !== null) { const t0 = performance.now(), dur = 900; const pas = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); grosN.textContent = String(Math.round(pct * e)); if (k < 1 && scr.isConnected) requestAnimationFrame(pas); }; requestAnimationFrame(pas); }
    scr.tabIndex = -1; setTimeout(() => scr.focus({ preventScroll: true }), 60); // focus dans la page, sans cercle sur un bouton
  }

  // ---------------------------------------------------------------- Calendrier du mois : jours notés, photos, série
  function calendrier(scr) {
    const ui = U(), h = ui.h, S = ui.S;
    const old = scr.querySelector('.pg3-cal'); if (old) old.remove();
    const P = window.CapPhotos, vis = {}; (P && P.liste ? P.liste().filter(x => x.categorie === 'visage') : []).forEach(x => { if (!vis[x.date]) vis[x.date] = x; });
    const seances = {}; (S.seances || []).forEach(l => { if (l && l.date) seances[l.date] = (seances[l.date] || 0) + 1; });
    const pesees = {}; (S.pesees || []).forEach(r => { if (r && r.date) pesees[r.date] = r.poids; });
    const J = S.journaux || {};
    const kcal = id => { const it = (J[id] && J[id].items) || []; return it.length && E() ? Math.round(E().totaux(it).k) : 0; };
    const note = id => kcal(id) > 0 || (J[id] && J[id].eauMl > 0) || seances[id] || pesees[id] !== undefined || vis[id];
    let serie = null;
    try { serie = window.CapFlammes && window.CapAccueil ? window.CapFlammes.calculer(window.CapAccueil.entreeFlamme(ui.derive())).serie : null; } catch (e) { serie = null; }
    const auj = ui.dayId(), d0 = new Date(); let an = d0.getFullYear(), mo = d0.getMonth();
    const titre = h('h2', { class: 'pg3-ct' }), grille = h('div', { class: 'pg3-grille', role: 'grid' }), detail = h('p', { class: 'pg3-det', 'aria-live': 'polite' }, 'Touche un jour pour voir ce que tu as noté.');
    const tuiles = h('div', { class: 'pg3-tuiles' });
    const idDe = (y, m, j) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(j).padStart(2, '0');
    function dire(id) {
      const k = kcal(id), e = J[id] && J[id].eauMl, bits = [];
      if (k) bits.push(ui.fr(k) + ' kcal'); if (e) bits.push(ui.fr(Math.round(e / 100) / 10, 1) + ' L d’eau');
      if (seances[id]) bits.push(seances[id] > 1 ? seances[id] + ' séances' : 'séance faite'); if (pesees[id] !== undefined) bits.push(ui.fr(pesees[id], 1) + ' kg');
      if (vis[id]) bits.push('photo');
      detail.textContent = ui.fmtD(id) + ' · ' + (bits.length ? bits.join(' · ') : 'rien de noté');
    }
    function mois() {
      titre.textContent = new Date(an, mo, 1).toLocaleDateString('fr-FR', { month: 'long', year: an !== d0.getFullYear() ? 'numeric' : undefined }) + '.';
      grille.textContent = '';
      ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach(x => grille.append(h('span', { class: 'pg3-js' }, x)));
      const dec = (new Date(an, mo, 1).getDay() + 6) % 7, n = new Date(an, mo + 1, 0).getDate();
      for (let k = 0; k < dec; k++) grille.append(h('span'));
      let notes = 0, nbS = 0;
      for (let j = 1; j <= n; j++) {
        const id = idDe(an, mo, j), ok = note(id), futur = id > auj;
        if (ok) notes++; if (seances[id]) nbS += seances[id];
        const b = h('button', { class: 'pg3-j' + (ok ? ' note' : '') + (id === auj ? ' auj' : '') + (futur ? ' futur' : '') + (seances[id] ? ' sport' : ''), type: 'button', 'aria-label': ui.fmtD(id) + (ok ? ', notes' : ''), onclick: () => { grille.querySelectorAll('.choisi').forEach(x => x.classList.remove('choisi')); b.classList.add('choisi'); dire(id); } });
        if (vis[id] && P) { const im = P.img(vis[id], 'pg3-jimg'); im.alt = ''; b.append(im); } else b.append(String(j));
        grille.append(b);
      }
      tuiles.textContent = '';
      const t = (k, v, cls) => h('div', { class: 'pg3-tu' + (cls ? ' ' + cls : '') }, h('span', null, k), h('b', { class: 'num' }, v));
      tuiles.append(t('Série', serie === null ? '—' : serie + ' j'), t('Jours notés', String(notes)), t('Séances', String(nbS), 'bleu'));
    }
    const nav = (d) => { mo += d; if (mo < 0) { mo = 11; an--; } if (mo > 11) { mo = 0; an++; } mois(); };
    const chev = (d, lab) => h('button', { class: 'pg3-nav press', type: 'button', 'aria-label': lab, onclick: () => nav(d), html: '<svg viewBox="0 0 24 24"><path d="' + (d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7') + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
    const feuille = h('div', { class: 'pg3-cal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Calendrier' },
      h('div', { class: 'pg3-cf' },
        h('div', { class: 'pg3-ch' }, h('button', { class: 'pg3-rond press', type: 'button', 'aria-label': 'Fermer le calendrier', onclick: () => feuille.remove(), html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' }), h('span'), chev(-1, 'Mois précédent'), chev(1, 'Mois suivant')),
        titre, h('p', { class: 'pg3-cs' }, 'Chaque jour noté s’allume ; tes photos du visage apparaissent à leur date.'),
        h('div', { class: 'pg3-cg' }, grille), detail, tuiles));
    feuille.addEventListener('click', e => { if (e.target === feuille) feuille.remove(); });
    scr.append(feuille); mois();
  }
  window.CapProgres = { ouvrir, series };
})();
