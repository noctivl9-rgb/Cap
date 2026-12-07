/* Cap — page Effort (d'après « Effort », useprocess.xyz ; dessin et code propres à Cap).
 * Score d'effort en points lumineux, deux ondes bleues qui se croisent jusqu'au repère, phrase du coach,
 * zones cardiaques, minutes actives, calories, cartes de détail, rapport, 30 derniers jours, calendrier.
 * Données réelles uniquement : séances enregistrées et activités notées. Pas de capteur relié → « — ».
 * Score = minutes d'effort du jour sur 90 (100 % = 90 min). Durée d'une séance : mesurée, sinon durée prévue
 * par le programme. Calories : estimations Cap (MET × poids), métabolisme de repos du profil. */
(function () {
  'use strict';
  const U = () => window.CapUI, M = () => window.CapMotion, E = () => window.CapEngine;
  const JOUR = 864e5, PLEIN = 90, OMS = 22; // 150 min par semaine recommandées ≈ 22 min par jour
  const G = {
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100']
  };
  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const ms = id => new Date(id + 'T12:00').getTime();
  const decale = (id, n) => U().dayId(new Date(ms(id) + n * JOUR));
  const somme = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0);

  // ---------------------------------------------------------------- Données
  function contexte() {
    const ui = U(), S = ui.S, d = ui.derive();
    const kg = (window.CapJournal && window.CapJournal.poidsActuel && window.CapJournal.poidsActuel()) || (S.profil || {}).poids || null;
    return { S, d, kg, prog: d.prog && d.prog.ok ? d.prog : null, phys: d.phys && d.phys.ok ? d.phys : null };
  }
  function jour(C, id) {
    const j = (C.S.journaux || {})[id] || {};
    const acts = (j.activites || []).filter(a => a && a.min > 0);
    const seances = (C.S.seances || []).filter(l => l.date === id).map(l => {
      const plan = C.prog ? (C.prog.seances || []).find(x => x.cle === l.cle) : null;
      const mesure = l.dureeMin > 0, min = mesure ? l.dureeMin : plan && plan.duree ? plan.duree : 0;
      return { nom: l.nom || 'Séance', min, prevue: !mesure && min > 0, kcal: C.kg ? E().kcalActivite(/^C/.test(l.cle || '') ? 'marche' : 'muscu', min, C.kg) : 0 };
    });
    const minAct = somme(acts, a => a.min), minSe = somme(seances, s => s.min), minutes = minAct + minSe;
    return { id, acts, seances, minAct, minSe, minutes, kcal: somme(acts, a => a.kcal) + somme(seances, s => s.kcal), score: Math.min(100, Math.round(minutes / PLEIN * 100)), note: acts.length + seances.length > 0 };
  }
  function objectif(id) {
    const x = U().seanceDuJour(id), se = x && x.se && x.se.duree ? x.se : null, min = se ? se.duree : OMS;
    return { min, pct: Math.round(min / PLEIN * 100), se };
  }
  function phrase(J, O, auj) {
    if (!J.note) return (auj ? 'Rien de noté aujourd’hui pour l’instant. ' : 'Rien de noté ce jour-là. ') + (O.se ? 'Ta séance « ' + O.se.nom + ' » (' + O.se.duree + ' min) mène à ' + O.pct + ' %.' : 'Objectif : ' + O.pct + ' %, soit ' + O.min + ' min d’activité modérée.');
    if (J.score >= O.pct) return 'Tu es à ' + J.score + ' % d’effort, pour un objectif de ' + O.pct + ' % : objectif atteint. ' + (J.score >= 70 ? 'Grosse journée, pense à bien récupérer.' : 'Garde ce rythme.');
    const manque = O.pct - J.score, mn = Math.max(5, Math.round(manque * PLEIN / 100 / 5) * 5);
    return 'Tu es à ' + J.score + ' % d’effort, pour un objectif de ' + O.pct + ' %. Il te manque ' + manque + ' % pour atteindre ton objectif : ' + (O.se && !J.seances.length ? 'ta séance « ' + O.se.nom + ' » suffit.' : 'environ ' + mn + ' min de marche rapide suffisent.');
  }
  const titreJour = id => { const t = U().dayId(); if (id === t) return 'Aujourd’hui'; if (id === decale(t, -1)) return 'Hier'; return new Date(ms(id)).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/^./, c => c.toUpperCase()); };

  // ---------------------------------------------------------------- Page
  function ouvrir(dateInit) {
    const ui = U(), m = M(), h = ui.h, icon = ui.icon, fr = ui.fr;
    if (!m) return;
    let C = contexte(), sel = dateInit || ui.dayId();
    const scr = h('div', { class: 'ef', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Effort' });
    const esc = e => { if (e.key === 'Escape') { if (cal) fermerCal(); else fermer(); } };
    const fermer = () => { document.removeEventListener('keydown', esc); document.body.classList.remove('ef-ouvert'); X.t = 1; m.apres(m.reduit() ? 0 : 0.42, () => scr.remove()); };

    // ---------- Score en points
    const mat = h('div', { class: 'ef-mat', role: 'img' });
    let points = [];
    function afficherScore(v) {
      const chars = [...String(v)];
      mat.setAttribute('aria-label', 'Score d’effort : ' + v + ' %');
      const forme = chars.length + '';
      if (mat.dataset.forme !== forme) { mat.textContent = ''; points = []; chars.forEach(() => mat.appendChild(h('span', { class: 'ef-g' }))); mat.dataset.forme = forme; }
      let n = 0;
      chars.forEach((ch, ci) => {
        const box = mat.children[ci];
        G[ch].forEach((row, r) => [...row].forEach((b, c) => {
          let p = points[n];
          if (!p) { p = { el: h('i'), s: m.ressort('pop', 0) }; box.appendChild(p.el); points[n] = p; }
          const on = b === '1' ? 1 : 0;
          if (p.s.t !== on) m.apres(0.12 + (ci * 6 + c) * 0.024 + r * 0.03, () => { p.s.t = on; });
          n++;
        }));
      });
    }
    m.inscrire({ el: mat, frame: dt => points.forEach(p => m.pas(p.s, dt)), render() {
      points.forEach(p => { const x = p.s.x, o = m.borne(x, 0, 1); p.el.style.transform = 'scale(' + (0.5 + 0.5 * x).toFixed(3) + ')'; p.el.style.opacity = (0.07 + 0.93 * o).toFixed(3); });
    } });

    // ---------- Deux ondes bleues jusqu'au repère, puis la ligne qui reste
    const W0 = 360, H0 = 64, mid = H0 / 2;
    const onde = h('div', { class: 'ef-onde', 'aria-hidden': 'true', html: '<svg viewBox="0 0 ' + W0 + ' ' + H0 + '" preserveAspectRatio="none"><defs>'
      + '<linearGradient id="ef-go" gradientUnits="userSpaceOnUse" x1="0" x2="' + W0 + '"><stop offset="0" stop-color="#0a84ff" stop-opacity="0"/><stop offset=".22" stop-color="#1a8cff" stop-opacity=".55"/><stop offset=".55" stop-color="#2b95ff"/></linearGradient>'
      + '<linearGradient id="ef-gr" gradientUnits="userSpaceOnUse" x1="0" x2="' + W0 + '"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
      + '<filter id="ef-flou" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'
      + '<path class="base" d="M0 ' + mid + 'H' + W0 + '"/><g filter="url(#ef-flou)"><path class="o2"/><path class="o1"/><path class="reste"/></g><path class="rep" d="M-5.5 -7h11l-5.5 8z"/></svg>' });
    const [o2, o1, reste, rep] = onde.querySelectorAll('.o2,.o1,.reste,.rep');
    const grR = onde.querySelector('#ef-gr');
    const P = m.ressort('doux', 0);
    let phase = 0;
    m.inscrire({ el: onde, frame(dt) { m.pas(P, dt); if (!m.reduit()) phase += dt * 2.1; }, render() {
      const xe = W0 * (0.2 + 0.74 * Math.sqrt(m.borne(P.x, 0, 1))), A = 14 * Math.min(1, xe / 150);
      const ligne = sgn => { let d = ''; for (let x = 0; x <= xe + 0.1; x += 3) { const u = x / xe, env = Math.pow(Math.sin(Math.PI * Math.min(1, 0.5 + 0.5 * u)), 0.35) * Math.min(1, (1 - u) * 9) * Math.min(1, u * 3 + 0.2); d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + (mid + sgn * A * env * Math.sin(x / 17 - phase)).toFixed(2); } return d; };
      o1.setAttribute('d', ligne(1)); o2.setAttribute('d', ligne(-1));
      reste.setAttribute('d', 'M' + xe.toFixed(1) + ' ' + mid + 'H' + W0);
      grR.setAttribute('x1', xe.toFixed(1));
      rep.setAttribute('transform', 'translate(' + xe.toFixed(1) + ' ' + (mid - 3) + ')');
    } });

    // ---------- Coach
    const coachT = h('p', { class: 'ef-coach-t', 'aria-live': 'polite' });
    const demande = h('input', { class: 'ef-demande', type: 'text', enterkeyhint: 'send', placeholder: 'Demander à Coach…', 'aria-label': 'Question pour le coach', maxlength: '300' });
    const envoyer = () => { const q = demande.value.trim(); demande.value = ''; if (window.CapCoach) window.CapCoach.ouvrir(C.d, q ? { question: q } : null); };
    demande.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); envoyer(); } });
    const coach = h('section', { class: 'ef-carte ef-coach' }, coachT, h('div', { class: 'ef-demande-l' }, demande, h('button', { class: 'ef-plus press', type: 'button', 'aria-label': 'Ouvrir le coach', onclick: envoyer }, icon('plus'))));

    // ---------- Cartes du jour (reconstruites quand on change de jour)
    const zone = h('div', { class: 'ef-zone' });
    let zonesOuvertes = true;
    function carteZones() {
      const corps = h('div', { class: 'ef-z-l' }, ['Z5', 'Z4', 'Z3', 'Z2', 'Z1'].map(z => h('div', { class: 'ef-z' }, h('span', null, z), h('i'), h('b', null, '—'))), h('p', { class: 'ef-z-n' }, 'Aucun capteur cardiaque relié à Cap.'));
      corps.hidden = !zonesOuvertes;
      const t = h('button', { class: 'ef-z-t', type: 'button', 'aria-expanded': String(zonesOuvertes), 'aria-label': 'Afficher ou masquer les zones cardiaques', onclick: () => { zonesOuvertes = !zonesOuvertes; corps.hidden = !zonesOuvertes; t.setAttribute('aria-expanded', String(zonesOuvertes)); } }, h('i'));
      return h('section', { class: 'ef-carte ef-zones' }, h('div', { class: 'ef-k' }, icon('heart'), h('span', null, 'Zones cardiaques'), t), corps);
    }
    function barres(vals, cle) {
      const max = Math.max(30, ...vals);
      const box = h('div', { class: 'ef-barres', 'aria-hidden': 'true' });
      const sp = vals.map((v, i) => { const b = h('i', { class: i === vals.length - 1 ? 'cur' : '' }); box.appendChild(b); return { b, s: m.ressort('pose', 0), v: 0.12 + 0.88 * v / max, i }; });
      sp.forEach(x => m.apres(0.25 + x.i * 0.05, () => { x.s.t = x.v; }));
      m.inscrire({ el: box, frame: dt => sp.forEach(x => m.pas(x.s, dt)), render() { sp.forEach(x => { x.b.style.transform = 'scaleY(' + Math.max(0, x.s.x).toFixed(3) + ')'; }); } });
      return box;
    }
    function petite(ic, k, v, s, cls) { return h('section', { class: 'ef-carte ef-petite' }, h('div', { class: 'ef-k' }, icon(ic), h('span', null, k)), h('b', { class: 'ef-v' }, v), s ? h('span', { class: 'ef-s' + (cls ? ' ' + cls : '') }, s) : null); }
    function cartes(J, O) {
      const t = ui.dayId(), hier = jour(C, decale(sel, -1));
      const sept = []; for (let i = 6; i >= 0; i--) sept.push(jour(C, decale(sel, -i)).minutes);
      // Minutes actives
      const cMin = h('section', { class: 'ef-carte ef-duo-c' }, h('div', { class: 'ef-k' }, icon('run'), h('span', null, 'Minutes actives')), h('b', { class: 'ef-grand' }, J.minutes ? ui.nombre('ef-min-' + sel, J.minutes, v => fr(Math.round(v))) : '0', h('small', null, ' min')), barres(sept), h('span', { class: 'ef-s' }, (sel === t ? 'Hier ' : 'Veille ') + fr(hier.minutes) + ' min'));
      // Calories totales
      const repos = C.phys && C.phys.bmr ? C.phys.bmr : null, total = repos ? repos + J.kcal : J.kcal;
      const K = m.ressort('doux', 0); const knob = h('i', { class: 'ef-knob' }), fil = h('span', { class: 'ef-fil', 'aria-hidden': 'true' }, h('i', { class: 'ef-fil-p' }), knob);
      m.apres(0.35, () => { K.t = repos && C.phys.tdee ? m.borne(total / C.phys.tdee, 0.04, 1) : m.borne(J.kcal / 600, 0.04, 1); });
      m.inscrire({ el: fil, frame: dt => m.pas(K, dt), render() { fil.style.setProperty('--k', K.x.toFixed(4)); } });
      const cKcal = h('section', { class: 'ef-carte ef-duo-c' }, h('div', { class: 'ef-k' }, icon('flame'), h('span', null, repos ? 'Calories totales' : 'Calories actives')), h('b', { class: 'ef-grand' }, ui.nombre('ef-kcal-' + sel, total, v => fr(Math.round(v))), h('small', null, ' kcal')), fil,
        h('div', { class: 'ef-kcal-b' }, h('span', null, 'Actives'), h('b', null, repos ? fr(J.kcal) + ' + ' + fr(repos) + ' au repos' : fr(J.kcal) + ' · repos inconnu')));
      // Détails
      const d = J.minutes - hier.minutes;
      const lundi = decale(sel, -((new Date(ms(sel)).getDay() + 6) % 7));
      let faites = 0; for (let i = 0; i < 7; i++) { const id = decale(lundi, i); if (id <= sel && (C.S.seances || []).some(l => l.date === id)) faites++; }
      const prevues = C.prog && C.prog.planning ? C.prog.planning.length : null;
      const se = J.seances[0];
      const grille = h('div', { class: 'ef-grille' },
        petite('dumbbell', 'Entraînement', J.minSe ? (J.seances.some(s => s.prevue) ? '≈ ' : '') + J.minSe + ' min' : '—', se ? se.nom : O.se ? 'Prévu : ' + O.se.nom : 'Jour sans séance'),
        petite('run', 'Activités', J.minAct ? J.minAct + ' min' : '—', J.acts.length ? J.acts.map(a => a.n).slice(0, 2).join(', ') : 'Aucune notée'),
        petite('bolt', 'Exercice', J.minutes + ' min', J.minutes || hier.minutes ? (d >= 0 ? '▲ +' : '▼ −') + Math.abs(d) + ' min' : null, d >= 0 ? 'up' : 'down'),
        petite('check', 'Séances', prevues ? faites + ' / ' + prevues : String(faites), 'cette semaine'));
      // Rapport
      const rapport = h('section', { class: 'ef-carte ef-rapport' }, h('div', { class: 'ef-rap-t' }, h('div', { class: 'ef-k' }, icon('chart'), h('span', null, 'Rapport d’effort')), h('p', null, 'Une lecture détaillée de ta journée, calculée par Cap.')),
        h('button', { class: 'ef-rap-b press', type: 'button', 'aria-label': 'Ouvrir le rapport d’effort', onclick: () => rapportJour(J, O) }, h('span', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v7.5M8.8 12.6 12 15.8l3.2-3.2"/></svg>' })));
      return [carteZones(), h('div', { class: 'ef-duo' }, cMin, cKcal), grille, rapport, carte30()];
    }
    function carte30() {
      const W = 300, H = 150, t = ui.dayId(), vals = [];
      for (let i = 29; i >= 0; i--) vals.push(jour(C, decale(t, -i)).score);
      const x = i => 4 + i * (W - 34) / 29, y = v => 12 + (H - 24) * (1 - v / 100);
      let g = '';
      [100, 75, 50, 25, 0].forEach(v => { g += '<path class="gl" d="M0 ' + y(v).toFixed(1) + 'H' + (W - 26) + '"/><text x="' + (W - 2) + '" y="' + (y(v) + 3.5).toFixed(1) + '">' + v + '</text>'; });
      // courbe lissée (Catmull-Rom → Bézier), sans dépasser 0 et 100
      const pt = i => [x(Math.max(0, Math.min(29, i))), y(vals[Math.max(0, Math.min(29, i))])], bor = v => Math.max(y(100), Math.min(y(0), v));
      let d = 'M' + pt(0).map(v => v.toFixed(1)).join(' ');
      for (let i = 0; i < 29; i++) { const p0 = pt(i - 1), p1 = pt(i), p2 = pt(i + 1), p3 = pt(i + 2); d += 'C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + bor(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + bor(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1); }
      const svg = h('div', { class: 'ef-30-g', role: 'img', 'aria-label': 'Score d’effort des 30 derniers jours, moyenne ' + Math.round(somme(vals, v => v) / 30) + ' %', html: '<svg viewBox="0 0 ' + W + ' ' + H + '">' + g + '<path class="ln" pathLength="1" d="' + d + '"/></svg>' });
      const ln = svg.querySelector('.ln'), D = m.ressort('courbe', 0);
      m.apres(0.5, () => { D.t = 1; });
      m.inscrire({ el: svg, frame: dt => m.pas(D, dt), render() { ln.style.strokeDashoffset = (1 - m.borne(D.x, 0, 1)).toFixed(4); } });
      return h('section', { class: 'ef-carte ef-30' }, h('h2', { class: 'ef-k' }, h('span', null, '30 derniers jours')), svg);
    }
    function rapportJour(J, O) {
      const li = (k, v) => h('div', { class: 'ef-r-l' }, h('span', null, k), h('b', null, v));
      const sept = []; for (let i = 0; i < 7; i++) sept.push(jour(C, decale(sel, -i)).score);
      ui.sheet('Rapport d’effort', [
        h('p', { class: 'muted sub' }, titreJour(sel) + ' · calculé par Cap, sans IA'),
        h('div', { class: 'ef-r' }, li('Score', J.score + ' %'), li('Objectif', O.pct + ' % · ' + O.min + ' min'), li('Minutes d’effort', J.minutes + ' min'), li('Calories d’activité', '≈ ' + fr(J.kcal) + ' kcal'), li('Moyenne sur 7 jours', Math.round(somme(sept, v => v) / 7) + ' %')),
        J.note ? h('div', { class: 'ef-r' }, J.seances.map(s => li(s.nom, (s.prevue ? '≈ ' : '') + s.min + ' min · ≈ ' + fr(s.kcal) + ' kcal')), J.acts.map(a => li(a.n, a.min + ' min · ≈ ' + fr(a.kcal || 0) + ' kcal'))) : h('p', { class: 'muted sub' }, 'Aucune séance ni activité notée ce jour-là.'),
        h('p', { class: 'foot muted' }, (O.se ? 'Objectif : durée de ta séance « ' + O.se.nom + ' ». ' : 'Objectif : 150 min par semaine, soit environ 22 min par jour. ') + '100 % = 90 min d’effort. Une séance sans durée mesurée compte sa durée prévue (≈). Calories estimées à ±20 % ; les zones cardiaques et les pas demandent un capteur, que Cap n’a pas.')
      ], { focus: false });
    }

    // ---------- Calendrier
    let cal = null, moisVu = null;
    const C2 = m.ressort('doux', 1);
    function ouvrirCal() {
      moisVu = sel.slice(0, 7);
      cal = h('div', { class: 'ef-cal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Calendrier' });
      dessinerCal();
      scr.appendChild(cal);
      C2.x = 1; C2.t = 0;
      const c = cal; // la variable « cal » repasse à null à la fermeture, pendant que l'animation continue
      m.inscrire({ el: c, frame: dt => m.pas(C2, dt), render() { c.style.transform = 'translateY(' + (C2.x * 100).toFixed(2) + '%)'; } });
      setTimeout(() => { const b = cal && cal.querySelector('.ef-rond'); if (b) b.focus({ preventScroll: true }); }, 60);
    }
    function fermerCal() { if (!cal) return; const c = cal; cal = null; C2.t = 1; m.apres(m.reduit() ? 0 : 0.45, () => c.remove()); entete.focus({ preventScroll: true }); }
    function dessinerCal() {
      const t = ui.dayId(), [an, mo] = moisVu.split('-').map(Number), premier = new Date(an, mo - 1, 1), nb = new Date(an, mo, 0).getDate();
      const vide = (premier.getDay() + 6) % 7, cases = [];
      for (let i = 0; i < vide; i++) cases.push(h('span'));
      for (let jn = 1; jn <= nb; jn++) {
        const id = moisVu + '-' + String(jn).padStart(2, '0'), fut = id > t, J = fut ? null : jour(C, id);
        const b = h('button', { class: 'ef-cj' + (id === sel ? ' on' : '') + (fut ? ' fut' : ''), type: 'button', disabled: fut, 'aria-pressed': String(id === sel), 'aria-label': new Date(ms(id)).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + (J ? ', ' + (J.note ? J.minutes + ' min d’effort' : 'rien de noté') : ''),
          onclick: () => { fermerCal(); cascade(choisir(id), 0.12); } }, h('b', null, String(jn)), J && J.note ? h('i') : null);
        b.style.setProperty('--r', ((vide + jn - 1) * 0.012).toFixed(3) + 's');
        cases.push(b);
      }
      const prec = decaleMois(moisVu, -1), suiv = decaleMois(moisVu, 1);
      cal.textContent = '';
      ui.add(cal,
        h('header', { class: 'ef-cal-h' }, h('button', { class: 'ef-rond press', type: 'button', 'aria-label': 'Fermer le calendrier', onclick: fermerCal }, icon('close')), h('b', null, 'Calendrier'), h('span', { style: 'width:40px' })),
        h('div', { class: 'ef-cal-m' }, h('button', { class: 'ef-fl', type: 'button', 'aria-label': 'Mois précédent', onclick: () => { moisVu = prec; dessinerCal(); } }, icon('back')), h('b', null, MOIS[mo - 1] + ' ' + an), h('button', { class: 'ef-fl', type: 'button', 'aria-label': 'Mois suivant', disabled: suiv > t.slice(0, 7), onclick: () => { moisVu = suiv; dessinerCal(); } }, icon('chev'))),
        h('div', { class: 'ef-cal-s', 'aria-hidden': 'true' }, ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => h('span', null, x))),
        h('div', { class: 'ef-cal-g' }, cases));
    }
    const decaleMois = (ym, n) => { const [a, mo] = ym.split('-').map(Number), d = new Date(a, mo - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

    // ---------- En-tête et écran
    const libJour = h('span');
    const entete = h('button', { class: 'ef-jour press', type: 'button', 'aria-haspopup': 'dialog', onclick: ouvrirCal }, h('i', { class: 'ef-ical', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path class="pl" d="M8 13.5h2v2H8zM11 13.5h2v2h-2zM14 13.5h2v2h-2z"/></svg>' }), libJour, h('i', { class: 'ef-chev', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>' }));
    const hero = h('section', { class: 'ef-hero' }, mat, h('p', { class: 'ef-lbl' }, 'Score d’effort'), onde);
    const X = m.ressort('doux', 1);
    const corps = h('div', { class: 'ef-corps' }, hero, coach, zone);
    ui.add(scr, h('header', { class: 'ef-barre' }, h('button', { class: 'ef-rond press', type: 'button', 'aria-label': 'Retour', onclick: fermer }, icon('back')), entete, h('button', { class: 'ef-rond ef-x press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('close'))), corps);
    let ent = [];
    m.inscrire({ el: scr, frame(dt) { m.pas(X, dt); ent.forEach(e => m.pas(e.s, dt)); }, render() {
      scr.style.transform = 'translateX(' + (X.x * 100).toFixed(2) + '%)';
      ent.forEach(e => { const v = e.s.x; e.el.style.opacity = m.borne(v, 0, 1).toFixed(3); e.el.style.transform = 'translateY(' + ((1 - v) * 26).toFixed(2) + 'px)'; });
    } });
    function cascade(els, d0) { const nouv = els.map(el => ({ el, s: m.ressort('fondu', 0) })); ent = ent.filter(e => e.el.isConnected).concat(nouv); nouv.forEach((e, i) => m.apres(d0 + i * 0.05, () => { e.s.t = 1; })); }

    function choisir(id) {
      sel = id; C = contexte();
      const J = jour(C, sel), O = objectif(sel);
      libJour.textContent = titreJour(sel);
      entete.setAttribute('aria-label', titreJour(sel) + ', ouvrir le calendrier');
      afficherScore(J.score);
      P.t = J.score / 100;
      coachT.textContent = phrase(J, O, sel === ui.dayId());
      const els = cartes(J, O);
      zone.textContent = ''; ui.add(zone, els);
      return els;
    }
    const premiers = choisir(sel);
    document.body.appendChild(scr); document.body.classList.add('ef-ouvert'); document.addEventListener('keydown', esc);
    X.t = 0;
    cascade([hero, coach].concat(premiers), 0.08);
    setTimeout(() => { const b = scr.querySelector('.ef-rond'); if (b) b.focus({ preventScroll: true }); }, 60);
    // Données qui changent pendant que la page est ouverte (synchro) : on relit au retour sur l'appli
    const vis = () => { if (!scr.isConnected) { document.removeEventListener('visibilitychange', vis); return; } if (!document.hidden) choisir(sel); };
    document.addEventListener('visibilitychange', vis);
  }

  // Résumé pour la tuile d'Aujourd'hui
  function resume() { const C = contexte(), id = U().dayId(), J = jour(C, id), O = objectif(id); return { score: J.score, minutes: J.minutes, objectif: O.pct }; }
  window.CapEffort = { ouvrir, resume, _jour: jour, _objectif: objectif };
})();
