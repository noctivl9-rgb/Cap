/* Cap — écran Poids, sombre et animé (ouvert depuis Aujourd'hui : sous-titre « poids → objectif » et tuile Poids).
 * Composants animés par ressorts (motion.js), recréés d'après Motion Studies (designbookmark.com/motion) :
 * chiffres en points lumineux, phrase qui roule (Word roll), courbe (Stat card), compteur ± (Number stepper),
 * segments avec légende floutée (Segmented control), série de pesées.
 * Seules les pesées enregistrées sont utilisées ; rien n'est estimé. */
(function () {
  'use strict';
  const U = () => window.CapUI, M = () => window.CapMotion;
  const DATE_OBJ = '2027-01-31', POIDS_OBJ = 64, JOUR = 864e5;

  // Chiffres 5 × 7 points, comme un afficheur
  const G = {
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    ',': ['00', '00', '00', '00', '00', '01', '10'], '-': ['000', '000', '000', '111', '000', '000', '000']
  };

  const jourId = t => U().dayId(new Date(t));
  const ms = id => new Date(id + 'T12:00').getTime();
  function donnees() {
    const ui = U(), S = ui.S, p = S.profil || {};
    const rows = (S.pesees || []).filter(r => r && r.date && typeof r.poids === 'number').sort((a, b) => a.date.localeCompare(b.date));
    const actuel = rows.length ? rows[rows.length - 1].poids : (p.poids || null);
    const cible = p.objectif && p.objectif !== 'maintenir' && p.cible ? p.cible : POIDS_OBJ;
    // départ : poids du profil s'il est plus loin de l'objectif que la première pesée
    const depart = p.poids && rows.length && ((p.poids > rows[0].poids) === (actuel > cible)) ? p.poids : (rows.length ? rows[0].poids : actuel);
    const jours = Math.max(0, Math.ceil((ms(DATE_OBJ) - ms(ui.dayId())) / JOUR));
    const lb = ui.unite() === 'lb';
    return { rows, actuel, cible, depart, jours, k: lb ? ui.LB : 1, u: lb ? 'lb' : 'kg' };
  }
  const f1 = v => U().fr(Math.round(v * 10) / 10, 1);
  const signe = v => (v > 0.04 ? '+' : v < -0.04 ? '−' : '') + f1(Math.abs(v));
  // Poids au jour t par interpolation entre deux pesées (bornes : première et dernière)
  function poidsA(rows, t) {
    if (!rows.length) return null;
    if (t <= ms(rows[0].date)) return rows[0].poids;
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i], ta = ms(a.date), tb = ms(b.date);
      if (t <= tb) return a.poids + (b.poids - a.poids) * (tb === ta ? 1 : (t - ta) / (tb - ta));
    }
    return rows[rows.length - 1].poids;
  }
  // Variation sur n jours (null si pas de pesée assez ancienne)
  function variation(rows, n) {
    if (rows.length < 2) return null;
    const fin = ms(rows[rows.length - 1].date), debut = fin - n * JOUR;
    if (ms(rows[0].date) > debut + n * JOUR * 0.4) return null;
    return rows[rows.length - 1].poids - poidsA(rows, debut);
  }

  function ouvrir() {
    const ui = U(), m = M(), h = ui.h, icon = ui.icon;
    if (!m) return;
    let D = donnees();
    const scr = h('div', { class: 'pz', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Poids' });
    const fermer = () => { document.removeEventListener('keydown', esc); X.t = 1; m.apres(m.reduit() ? 0 : 0.42, () => scr.remove()); };
    const esc = e => { if (e.key === 'Escape') fermer(); };

    // ---------- Chiffres en points (poids actuel)
    const mat = h('div', { class: 'pz-mat', role: 'img' });
    let points = [];
    function afficherPoids(v) {
      const txt = v === null ? '--' : f1(v * D.k);
      mat.setAttribute('aria-label', v === null ? 'Poids inconnu' : txt + ' ' + D.u);
      const chars = [...txt];
      const memes = points.length && mat.dataset.forme === chars.map(c => (G[c] || G['-'])[0].length).join();
      if (!memes) { mat.textContent = ''; points = []; }
      let col = 0, n = 0;
      chars.forEach(ch => {
        const g = G[ch] || G['-'], w = g[0].length;
        const box = memes ? null : mat.appendChild(h('span', { class: 'pz-g', style: '--w:' + w })); // même forme : on garde les points
        g.forEach((row, r) => [...row].forEach((b, c) => {
          let p = points[n];
          if (!p) { p = { el: h('i'), s: m.ressort('pop', 0) }; box.appendChild(p.el); points[n] = p; }
          const on = b === '1' ? 1 : 0;
          if (p.s.t !== on) m.apres((col + c) * 0.022 + r * 0.006, () => { p.s.t = on; });
          n++;
        }));
        col += w + 1;
      });
      mat.dataset.forme = chars.map(c => (G[c] || G['-'])[0].length).join();
    }
    m.inscrire({ el: mat, frame: dt => points.forEach(p => m.pas(p.s, dt)), render() {
      points.forEach(p => { const x = p.s.x, o = m.borne(x, 0, 1); p.el.style.transform = 'scale(' + (0.42 + 0.58 * x).toFixed(3) + ')'; p.el.style.opacity = (0.13 + 0.87 * o).toFixed(3); p.el.classList.toggle('on', x > 0.6); });
    } });

    // ---------- Progression départ → objectif (deux ondes qui se croisent jusqu'au repère)
    const W0 = 340, H0 = 64;
    const onde = h('div', { class: 'pz-onde', 'aria-hidden': 'true', html: '<svg viewBox="0 0 ' + W0 + ' ' + H0 + '" preserveAspectRatio="none"><path class="o1"/><path class="o2"/><path class="reste"/><path class="rep" d="M-6 -8h12l-6 9z"/></svg>' });
    const [o1, o2, reste, rep] = onde.querySelectorAll('path');
    const P = m.ressort('doux', 0);
    let phase = 0;
    const progres = () => D.actuel === null || D.depart === D.cible ? 0 : m.borne((D.depart - D.actuel) / (D.depart - D.cible), 0.04, 1);
    m.inscrire({ el: onde, frame(dt) { m.pas(P, dt); if (!m.reduit()) phase += dt * 1.6; }, render() {
      const xe = 8 + P.x * (W0 - 16), mid = H0 / 2, A = 15 * Math.min(1, xe / 140); // petite vague tant que la progression est courte
      const ligne = sgn => { let d = ''; for (let x = 0; x <= xe; x += 3) { const u = xe ? x / xe : 0, env = Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.5 + 0.5 * u * u)), 0.7) * Math.min(1, u * 6); d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + (mid + sgn * A * env * Math.sin(x / 19 - phase)).toFixed(2); } return d || 'M0 ' + mid; };
      o1.setAttribute('d', ligne(1)); o2.setAttribute('d', ligne(-1));
      reste.setAttribute('d', 'M' + xe.toFixed(1) + ' ' + mid + 'H' + W0);
      rep.setAttribute('transform', 'translate(' + xe.toFixed(1) + ' ' + (mid - 4) + ')');
    } });

    // ---------- Phrase qui roule (Word roll)
    const slot = h('span', { class: 'pz-slot', 'aria-hidden': 'true' });
    const roll = h('div', { class: 'pz-roll', role: 'button', tabindex: '0' }, h('span', { class: 'pz-lead', 'aria-hidden': 'true' }, 'Il te reste'), slot);
    const largeur = m.ressort('largeur', 0);
    let mots = [], vivants = [], im = 0, minu = null;
    function motsRoll() {
      if (D.actuel === null) return ['une pesée à noter'];
      const r = Math.abs(D.actuel - D.cible);
      if (r < 0.15) return ['0 kg : objectif atteint'];
      const out = [f1(r * D.k) + ' ' + D.u];
      if (D.jours > 0) out.push(D.jours + ' jour' + (D.jours > 1 ? 's' : ''), f1(r / (D.jours / 7) * D.k) + ' ' + D.u + ' par semaine');
      return out;
    }
    function montrerMot(mot, premier) {
      vivants.forEach(w => { if (w.out) return; w.out = true; w.l.forEach((l, k) => m.apres(k * 0.022, () => { l.s.t = -1; })); m.apres(1, () => { w.el.remove(); vivants = vivants.filter(x => x !== w); }); });
      const el = h('span', { class: 'pz-mot' });
      const l = [...mot].map(ch => { const c = h('span', { class: 'pz-ch' }, ch); el.appendChild(c); return { el: c, s: m.ressort('mot', 1) }; });
      slot.appendChild(el);
      l.forEach((x, k) => { if (premier) x.s.x = x.s.t = 0; else m.apres(0.06 + k * 0.028, () => { x.s.t = 0; }); });
      vivants.push({ el, l, out: false });
      largeur.t = el.offsetWidth; if (premier) largeur.x = largeur.t;
      roll.setAttribute('aria-label', 'Il te reste ' + mot);
    }
    const suivantMot = () => { im = (im + 1) % mots.length; montrerMot(mots[im]); planifier(); };
    const planifier = () => { if (minu) m.annuler(minu); if (mots.length > 1) minu = m.apres(2.6, () => { if (scr.isConnected) suivantMot(); }); };
    roll.addEventListener('click', () => { if (mots.length > 1) suivantMot(); });
    roll.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && mots.length > 1) { e.preventDefault(); suivantMot(); } });
    m.inscrire({ el: roll, frame(dt) { m.pas(largeur, dt); vivants.forEach(w => w.l.forEach(l => m.pas(l.s, dt))); }, render() {
      slot.style.width = largeur.x.toFixed(1) + 'px';
      vivants.forEach(w => w.l.forEach(l => { const y = l.s.x; l.el.style.transform = 'translateY(' + (y * 105).toFixed(1) + '%)'; l.el.style.opacity = m.borne(1 - Math.abs(y) * 0.9, 0, 1).toFixed(3); }));
    } });
    const objTxt = h('p', { class: 'pz-sous' });

    // ---------- Carte courbe (Stat card) : Semaine, Mois, Tout
    const RANGES = [['Semaine', 7], ['Mois', 30], ['Tout', 0]];
    const pts = Array.from({ length: 12 }, () => m.ressort('courbe', 0.5));
    const val = m.ressort('valeur', 0), PX = m.ressort('pilule', 0), PW = m.ressort('pilule', 0);
    const grand = h('p', { class: 'pz-grand num' }), lab = h('p', { class: 'pz-lab' }), puce = h('span', { class: 'pz-puce' });
    const ligneC = document.createElementNS('http://www.w3.org/2000/svg', 'path'), aire = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const svg = h('div', { class: 'pz-cw', html: '<svg class="pz-chart" aria-hidden="true"><defs><linearGradient id="pz-aire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcaa2" stop-opacity=".28"/><stop offset="1" stop-color="#8fcaa2" stop-opacity="0"/></linearGradient></defs></svg>' });
    const chart = svg.querySelector('svg'); aire.setAttribute('fill', 'url(#pz-aire)'); ligneC.setAttribute('class', 'pz-ligne'); chart.append(aire, ligneC);
    const point = h('span', { class: 'pz-dot' }); svg.appendChild(point);
    const vide = h('p', { class: 'pz-vide' }, 'Ajoute au moins 2 pesées pour voir ta courbe.');
    svg.appendChild(vide);
    const pilule = h('span', { class: 'pz-pill' });
    const btnsR = RANGES.map((r, i) => h('button', { type: 'button', class: 'press', 'aria-pressed': 'false', onclick: () => choisirR(i) }, r[0]));
    let ir = 1, aVar = false;
    function choisirR(i) {
      ir = i; btnsR.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', String(k === i)); });
      PX.t = btnsR[i].offsetLeft; PW.t = btnsR[i].offsetWidth; if (!PW.x) { PX.x = PX.t; PW.x = PW.t; }
      const rows = D.rows, n = RANGES[i][1];
      vide.hidden = rows.length >= 2; chart.style.opacity = rows.length >= 2 ? '' : '0'; point.hidden = rows.length < 2;
      if (rows.length < 2) { pts.forEach(p => { p.t = 0.5; }); aVar = false; val.t = 0; lab.textContent = 'Variation'; puce.textContent = '–'; puce.className = 'pz-puce'; return; }
      const fin = ms(rows[rows.length - 1].date), debut = n ? fin - n * JOUR : ms(rows[0].date);
      const vs = pts.map((_, k) => poidsA(rows, debut + (fin - debut) * k / 11));
      const lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs), pad = Math.max(0.3, (hi - lo) * 0.15);
      pts.forEach((p, k) => m.apres(k * 0.03, () => { if (ir === i) p.t = (vs[k] - lo + pad) / (hi - lo + 2 * pad); }));
      const dv = vs[11] - vs[0]; aVar = true; val.t = dv * D.k;
      lab.textContent = 'Variation · ' + (n ? n + ' jours' : 'depuis le début');
      const bon = D.cible < D.actuel ? dv <= 0 : D.cible > D.actuel ? dv >= 0 : Math.abs(dv) < 0.5;
      puce.textContent = bon ? 'Bonne direction' : 'À surveiller'; puce.className = 'pz-puce ' + (bon ? 'ok' : 'ko');
    }
    m.inscrire({ el: svg, frame(dt) { pts.forEach(p => m.pas(p, dt)); [val, PX, PW].forEach(s => m.pas(s, dt)); }, render() {
      const Wc = chart.clientWidth || 300, Hc = 96, n = pts.length;
      chart.setAttribute('viewBox', '0 0 ' + Wc + ' ' + Hc);
      const xy = pts.map((p, i) => [4 + i / (n - 1) * (Wc - 8), 8 + (1 - m.borne(p.x, -0.05, 1.05)) * (Hc - 16)]);
      let d = 'M' + xy[0][0].toFixed(2) + ' ' + xy[0][1].toFixed(2);
      for (let i = 0; i < n - 1; i++) { const p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2; d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(2) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(2) + ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(2) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(2) + ' ' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2); }
      ligneC.setAttribute('d', d); aire.setAttribute('d', d + ' L' + xy[n - 1][0].toFixed(2) + ' ' + Hc + ' L' + xy[0][0].toFixed(2) + ' ' + Hc + ' Z');
      point.style.transform = 'translate(' + (xy[n - 1][0] - 4.5).toFixed(2) + 'px,' + (xy[n - 1][1] - 4.5).toFixed(2) + 'px)';
      grand.textContent = aVar ? signe(val.x) + ' ' + D.u : '–';
      pilule.style.transform = 'translateX(' + PX.x.toFixed(2) + 'px)'; pilule.style.width = PW.x.toFixed(2) + 'px';
    } });

    // ---------- Compteur ± pour la pesée du jour (Number stepper), maintien = défilement rapide
    const MIN = 30, MAX = 300;
    let v = Math.round((D.actuel || 70) * D.k * 10) / 10, dir = 1;
    const na = h('span', null, f1(v)), nb = h('span'), num = h('div', { class: 'pz-num num', 'aria-live': 'polite' }, na, nb);
    const R = m.ressort('roule', 0), KM = m.ressort('choc', 0), KP = m.ressort('choc', 0), NN = m.ressort('bouge', 0);
    const moins = h('button', { class: 'pz-b', type: 'button', 'aria-label': 'Moins 100 grammes', html: '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>' });
    const plus = h('button', { class: 'pz-b', type: 'button', 'aria-label': 'Plus 100 grammes', html: '<svg viewBox="0 0 24 24"><path d="M6 12h12M12 6v12"/></svg>' });
    function changer(s) {
      const nv = Math.round((v + s * 0.1) * 10) / 10;
      if (nv < MIN * D.k || nv > MAX * D.k) { (s < 0 ? KM : KP).v = 300 * s; NN.v = 160 * s; return; }
      nb.textContent = f1(v); v = nv; na.textContent = f1(v); dir = s; R.x = 1; R.v = 0;
    }
    [[moins, -1], [plus, 1]].forEach(([b, s]) => {
      let rep = null, att = null;
      const stop = () => { clearTimeout(att); clearInterval(rep); att = rep = null; };
      b.addEventListener('pointerdown', e => { e.preventDefault(); changer(s); att = setTimeout(() => { rep = setInterval(() => changer(s), 70); }, 380); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, stop));
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); changer(s); } });
    });
    m.inscrire({ el: num, frame: dt => [R, KM, KP, NN].forEach(s => m.pas(s, dt)), render() {
      const r = R.x;
      na.style.transform = 'translateY(' + (dir * r * 100).toFixed(2) + '%)'; na.style.opacity = m.borne(1 - Math.abs(r), 0, 1).toFixed(3);
      nb.style.transform = 'translateY(' + ((r - 1) * dir * 100).toFixed(2) + '%)'; nb.style.opacity = m.borne(r, 0, 1).toFixed(3);
      moins.style.transform = 'translateX(' + (KM.x * 0.06).toFixed(2) + 'px)'; plus.style.transform = 'translateX(' + (KP.x * 0.06).toFixed(2) + 'px)';
      num.style.transform = 'translateX(' + (NN.x * 0.04).toFixed(2) + 'px)';
    } });
    const enreg = h('button', { class: 'pz-ok press', type: 'button' }, 'Enregistrer');
    enreg.addEventListener('click', async () => {
      enreg.disabled = true;
      const t = ui.dayId(), deja = D.rows.find(r => r.date === t) || {};
      const body = Object.assign({}, deja, { date: t, poids: Math.round(v / D.k * 100) / 100 });
      try { await ui.put('pesees', t, body); ui.toast('Pesée enregistrée · ' + f1(v) + ' ' + D.u); if (window.CapSon) window.CapSon.jouer('valider'); rafraichir(); }
      catch (e) { ui.toast('Échec, réessaie'); }
      finally { enreg.disabled = false; }
    });

    // ---------- Rythme (Segmented control) : légende qui se floute puis remonte
    const SEG = [['7 jours', 7], ['30 jours', 30], ['90 jours', 90]];
    const hl = h('span', { class: 'pz-hl' }), cap = h('span', { class: 'pz-cap-t' });
    const btnsS = SEG.map((s, i) => h('button', { type: 'button', role: 'tab', class: 'press', onclick: () => choisirS(i) }, s[0]));
    const SX = m.ressort('segment', 0), SC = m.ressort('legende', 1);
    let is = -1, initS = true;
    function legende(i) {
      const dv = variation(D.rows, SEG[i][1]);
      cap.textContent = '';
      if (dv === null) cap.append(h('b', null, '–'), ' pas encore assez de pesées');
      else cap.append(h('b', null, signe(dv * D.k) + ' ' + D.u), ' sur ' + SEG[i][0]);
    }
    function choisirS(i, force) {
      if (i === is && !force) return;
      const premier = is === -1; is = i;
      btnsS.forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
      if (premier) { legende(i); return; }
      SC.t = 0; m.apres(0.14, () => { legende(is); SC.x = -0.4; SC.t = 1; });
    }
    const segEl = h('div', { class: 'pz-seg', role: 'tablist', 'aria-label': 'Rythme' }, hl, btnsS);
    m.inscrire({ el: segEl, frame(dt) { if (is < 0) return; SX.t = btnsS[is].offsetLeft; if (initS) { SX.x = SX.t; initS = false; } m.pas(SX, dt); m.pas(SC, dt); }, render() {
      if (is < 0) return;
      const w = btnsS[is].offsetWidth, sp = m.borne(Math.abs(SX.v) / 1400, 0, 0.22), c = SC.x, o = m.borne(c, 0, 1);
      hl.style.width = w + 'px'; hl.style.transform = 'translateX(' + SX.x.toFixed(2) + 'px) scale(' + (1 + sp).toFixed(4) + ',' + (1 - sp * 0.5).toFixed(4) + ')';
      cap.style.opacity = o.toFixed(3); cap.style.transform = 'translateY(' + (c < 0 ? -c * 10 : (1 - o) * -6).toFixed(2) + 'px)'; cap.style.filter = 'blur(' + ((1 - o) * 4).toFixed(2) + 'px)';
    } });

    // ---------- Série : semaines d'affilée avec au moins une pesée
    const serieN = h('b', { class: 'pz-serie-n num' }), serieL = h('p', { class: 'pz-serie-l' }), semaines = h('div', { class: 'pz-semaines' });
    const SP = m.ressort('pop', 1);
    function serie() {
      const auj = ms(U().dayId()), sem = [];
      for (let i = 7; i >= 0; i--) { const fin = auj - i * 7 * JOUR, deb = fin - 6 * JOUR; sem.push(D.rows.some(r => { const t = ms(r.date); return t >= deb && t <= fin; })); }
      let n = 0; for (let i = sem.length - (sem[sem.length - 1] ? 1 : 2); i >= 0 && sem[i]; i--) n++;
      return { sem, n };
    }
    function dessinerSerie(anime) {
      const s = serie();
      serieN.textContent = String(s.n); serieL.textContent = s.n > 1 ? 'semaines d’affilée avec une pesée' : s.n === 1 ? 'semaine avec une pesée' : 'Pèse-toi une fois par semaine pour lancer ta série';
      semaines.textContent = '';
      s.sem.forEach((ok, i) => semaines.appendChild(h('span', { class: 'pz-sem' + (ok ? ' ok' : '') + (i === s.sem.length - 1 ? ' cur' : ''), 'aria-label': (i === s.sem.length - 1 ? 'Cette semaine' : 'Il y a ' + (s.sem.length - 1 - i) + ' semaine' + (s.sem.length - 1 - i > 1 ? 's' : '')) + (ok ? ' : pesée' : ' : pas de pesée'), role: 'img' }, ok ? h('i', { html: '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>' }) : null)));
      if (anime) { SP.x = 0.6; SP.v = 0; SP.t = 1; }
    }
    m.inscrire({ el: serieN, frame: dt => m.pas(SP, dt), render() { serieN.style.transform = 'scale(' + SP.x.toFixed(3) + ')'; } });

    // ---------- Écran : glisse depuis la droite, cartes en cascade
    const X = m.ressort('doux', 1);
    const cartes = [
      h('section', { class: 'pz-hero' }, mat, h('p', { class: 'pz-k' }, 'Poids actuel · ' + D.u), onde),
      h('section', { class: 'pz-carte pz-coach' }, roll, objTxt),
      h('section', { class: 'pz-carte pz-stat' }, h('div', { class: 'pz-top' }, h('div', null, lab, grand), puce), svg, h('div', { class: 'pz-rseg' }, pilule, btnsR)),
      h('section', { class: 'pz-carte pz-stp' }, h('div', { class: 'pz-txt' }, h('b', null, 'Pesée du jour'), h('span', null, 'Le matin, à jeun')), h('div', { class: 'pz-ctl' }, moins, num, plus), enreg),
      h('section', { class: 'pz-carte' }, h('h2', { class: 'pz-h' }, 'Rythme'), segEl, h('div', { class: 'pz-cap' }, cap)),
      h('section', { class: 'pz-carte pz-serie' }, h('div', { class: 'pz-serie-h' }, h('span', { class: 'pz-flamme', 'aria-hidden': 'true' }), serieN), serieL, semaines)
    ];
    const ent = cartes.map(() => m.ressort('fondu', 0));
    const corps = h('div', { class: 'pz-corps' }, cartes);
    U().add(scr, h('header', { class: 'pz-barre' }, h('button', { class: 'pz-rond press', type: 'button', 'aria-label': 'Retour', onclick: fermer }, icon('back')), h('b', null, 'Poids'), h('span', { style: 'width:44px' })), corps);
    m.inscrire({ el: scr, frame(dt) { m.pas(X, dt); ent.forEach(s => m.pas(s, dt)); }, render() {
      scr.style.transform = 'translateX(' + (X.x * 100).toFixed(2) + '%)';
      cartes.forEach((c, i) => { const e = ent[i].x; c.style.opacity = m.borne(e, 0, 1).toFixed(3); c.style.transform = 'translateY(' + ((1 - e) * 26).toFixed(2) + 'px)'; });
    } });
    document.body.appendChild(scr); document.addEventListener('keydown', esc);
    X.t = 0; ent.forEach((s, i) => m.apres(0.08 + i * 0.045, () => { s.t = 1; }));

    function rafraichir(premier) {
      D = donnees();
      afficherPoids(D.actuel);
      P.t = progres();
      mots = motsRoll(); im = 0; montrerMot(mots[0], premier); planifier();
      objTxt.textContent = 'Objectif ' + f1(D.cible * D.k) + ' ' + D.u + (D.jours > 0 ? ' le ' + new Date(DATE_OBJ + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '') + (D.actuel !== null ? ' · départ ' + f1(D.depart * D.k) + ' ' + D.u : '');
      choisirR(ir); choisirS(is < 0 ? 0 : is, !premier); dessinerSerie(!premier);
    }
    rafraichir(true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { const w = vivants[vivants.length - 1]; if (w) largeur.t = w.el.offsetWidth; choisirR(ir); });
    setTimeout(() => { const b = scr.querySelector('.pz-rond'); if (b) b.focus({ preventScroll: true }); }, 60);
  }

  window.CapPoids = { ouvrir, poidsA, variation };
})();
