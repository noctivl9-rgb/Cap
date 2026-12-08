/* Cap — « Tes progrès » : plusieurs courbes sur un même graphique qu'on parcourt au doigt
 * (poids, calories, eau, minutes d'activité), progression vers l'objectif de poids et accès à la comparaison du visage.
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

  function ouvrir() {
    const ui = U(), h = ui.h, icon = ui.icon, S = ui.S, p = S.profil || {};
    const scr = h('div', { class: 'pg2', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tes progrès' });
    const fermer = () => { document.removeEventListener('keydown', esc); scr.classList.add('sort'); setTimeout(() => scr.remove(), 380); };
    const esc = e => { if (e.key === 'Escape') fermer(); };

    // Progression vers l'objectif de poids (départ → cible), seulement avec des pesées
    const ser = series(), pz = ser[0].pts.slice().sort((a, b) => a[0] - b[0]);
    const cible = p.objectif && p.objectif !== 'maintenir' && p.cible ? p.cible : null;
    let pct = null, phrase = 'Note ta première pesée pour suivre ta progression.';
    if (pz.length) {
      const dep = p.poids && Math.abs(p.poids - (cible || p.poids)) > Math.abs(pz[0][1] - (cible || pz[0][1])) ? p.poids : pz[0][1], act = pz[pz.length - 1][1];
      if (cible && dep !== cible) pct = Math.max(0, Math.min(100, Math.round((dep - act) / (dep - cible) * 100)));
      const dv = act - dep;
      phrase = (Math.abs(dv) < 0.05 ? 'Même poids qu’au départ' : (dv < 0 ? '−' : '+') + ui.fr(Math.round(Math.abs(dv) * 10) / 10, 1) + ' kg depuis le départ') + (cible ? ' · objectif ' + ui.fr(cible, 1) + ' kg' : '');
    }
    const grosN = h('b', { class: 'pg2-pct num' }, pct === null ? '—' : '0');
    const hero = h('section', { class: 'pg2-hero' }, h('div', { class: 'pg2-ligne' }, grosN, pct === null ? null : h('span', { class: 'pg2-u' }, '%')), h('p', { class: 'pg2-k' }, 'Vers ton objectif de poids'), h('p', { class: 'pg2-ph' }, phrase));

    const avec = ser.filter(x => x.pts.length).map(x => x.cle), deux = ['poids'].concat(['act', 'pas', 'kcal', 'eau', 'sommeil'].filter(k => avec.indexOf(k) >= 0).slice(0, 1));
    const g = window.CapGraphe.creer({ series: ser, plage: 1, hauteur: 200, visibles: avec.indexOf('poids') >= 0 ? deux : avec.slice(0, 2) });
    const carteG = h('section', { class: 'pg2-carte' }, g.el, h('p', { class: 'pg2-aide' }, 'Glisse le doigt sur le graphique pour voir chaque jour. Touche une pastille pour changer de courbe.'));

    // Moyennes sur 30 jours
    const lim = Date.now() - 30 * 864e5;
    const moy = ser.map(s => { const r = s.pts.filter(q => q[0] >= lim); return { s, n: r.length, v: r.length ? r.reduce((a, q) => a + q[1], 0) / r.length : null }; });
    const grille = h('section', { class: 'pg2-grille' }, moy.map(m => h('div', { class: 'pg2-tuile', style: '--c:' + m.s.couleur },
      h('span', { class: 'pg2-tk' }, h('i'), m.s.nom), h('b', { class: 'num' }, m.v === null ? '—' : ui.fr(Math.round(m.v * Math.pow(10, m.s.dec)) / Math.pow(10, m.s.dec), m.s.dec), h('small', null, ' ' + m.s.unite)),
      h('span', { class: 'pg2-ts' }, m.n ? 'moyenne · ' + m.n + ' jour' + (m.n > 1 ? 's' : '') + ' notés' : 'rien sur 30 jours'))));

    const visage = window.CapVisage ? h('button', { class: 'pg2-visage press', type: 'button', onclick: () => window.CapVisage.ouvrir() },
      h('span', { class: 'pg2-vi' }, icon('camera')), h('span', { class: 'pg2-vt' }, h('b', null, 'Comparer mon visage'), h('small', null, 'Une photo guidée, puis avant / après')), icon('chev')) : null;

    scr.append(h('header', { class: 'pg2-barre' }, h('button', { class: 'pg2-rond press', type: 'button', 'aria-label': 'Retour', onclick: fermer }, icon('back')), h('b', null, 'Tes progrès'), h('span', { style: 'width:40px' })),
      h('div', { class: 'pg2-corps' }, hero, carteG, grille, visage));
    document.body.appendChild(scr); document.addEventListener('keydown', esc);
    // compteur du pourcentage
    if (pct !== null) { const t0 = performance.now(), dur = 900; const pas = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); grosN.textContent = String(Math.round(pct * e)); if (k < 1 && scr.isConnected) requestAnimationFrame(pas); }; requestAnimationFrame(pas); }
    setTimeout(() => { const b = scr.querySelector('.pg2-rond'); if (b) b.focus({ preventScroll: true }); }, 60);
  }
  window.CapProgres = { ouvrir, series };
})();
