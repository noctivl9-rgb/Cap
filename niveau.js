/* Cap — test de niveau en musculation, avec un humain 3D qui fait l'exercice (rendu Blender + MakeHuman/MPFB).
 * Une question par exercice : « Combien de pompes en une série ? ». Quand on fait glisser la règle, l'humain avance dans
 * son mouvement (chaque cran = un bout de répétition) ; au repos, il continue lentement.
 * À la fin, Cap calcule : niveau par exercice (repères selon le sexe), niveau global, et la charge de départ
 * pour chaque exercice (≈ 70 % du maximum en répétitions, 75 % du max pour le soulevé de terre).
 * CapNiveau.ouvrir() ; CapNiveau.sprite(id) → { el, jouer, arreter } (humain animé seul, pour la séance guidée) ;
 * CapNiveau.cible(idExercice) → texte « 3 × 14 » d'après le dernier test, ou null. */
(function () {
  'use strict';
  const U = () => window.CapUI;
  const IMG = 24, COL = 6, TAILLE = 340;
  // Exercices du test. lvl : seuils [intermédiaire, avancé] pour homme / femme ; rel : rapporté au poids du corps.
  const EXOS = [
    { id: 'pompes', q: 'Combien de pompes en une série ?', unite: 'rép.', min: 0, max: 80, pas: 1, dep: 15, lvl: { h: [10, 30], f: [5, 20] }, prog: ['pompes', 'pompes_inclinees', 'pompes_pieds'] },
    { id: 'tractions', q: 'Combien de tractions en une série ?', unite: 'rép.', min: 0, max: 40, pas: 1, dep: 5, lvl: { h: [4, 12], f: [1, 6] }, prog: ['tractions', 'tractions_el', 'tractions_neg'] },
    { id: 'dips', q: 'Combien de dips en une série ?', unite: 'rép.', min: 0, max: 50, pas: 1, dep: 10, lvl: { h: [8, 20], f: [3, 12] }, prog: ['dips', 'dips_chaise'] },
    { id: 'squat', q: 'Combien de squats sans charge d’affilée ?', unite: 'rép.', min: 0, max: 120, pas: 1, dep: 25, lvl: { h: [20, 50], f: [20, 45] }, prog: ['squat_pdc'] },
    { id: 'souleve_terre', q: 'Ton max au soulevé de terre sur une répétition ?', unite: 'kg', min: 0, max: 300, pas: 2.5, dec: 1, dep: 80, rel: true, lvl: { h: [1.0, 2.0], f: [0.75, 1.5] }, prog: ['rdl_barre', 'souleve_terre'] }
  ];
  const NOMS = { 1: 'Débutant', 2: 'Intermédiaire', 3: 'Avancé' }, CLES = { 1: 'debutant', 2: 'intermediaire', 3: 'avance' };
  const fr = (v, d) => Number(v).toLocaleString('fr-FR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const vib = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Planches d'images (6 × 4) chargées une fois
  const planches = {};
  function planche(id) {
    if (!planches[id]) { const im = new Image(); im.decoding = 'async'; im.src = 'img/exos/' + id + '.webp'; planches[id] = im; }
    return planches[id];
  }

  // Humain animé dans un canvas. avancer(n) : n images de plus ; position(f) : image précise ; auto : boucle lente.
  function sprite(id, o) {
    o = o || {};
    const cv = document.createElement('canvas'); cv.className = 'nv-humain'; cv.setAttribute('aria-hidden', 'true');
    const ctx = cv.getContext('2d'); let im = planche(id), f = 0, raf = 0, auto = o.auto !== false, t0 = 0, pauseJusqua = 0;
    const dessiner = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round((r.width || 220) * dpr);
      if (cv.width !== w) { cv.width = w; cv.height = w; }
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (!im.complete || !im.naturalWidth) return;
      const k = ((Math.floor(f) % IMG) + IMG) % IMG;
      ctx.drawImage(im, (k % COL) * TAILLE, Math.floor(k / COL) * TAILLE, TAILLE, TAILLE, 0, 0, cv.width, cv.height);
    };
    im.addEventListener('load', dessiner);
    const boucle = t => {
      raf = 0; if (!cv.isConnected) return;
      if (auto && !reduit() && t > pauseJusqua) { if (!t0) t0 = t; f += (t - t0) / (o.duree || 2400) * IMG; }
      t0 = t; dessiner(); raf = requestAnimationFrame(boucle);
    };
    const jouer = () => { if (!raf) { t0 = 0; raf = requestAnimationFrame(boucle); } };
    const arreter = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
    setTimeout(() => { dessiner(); jouer(); }, 0);
    return {
      el: cv, jouer, arreter, dessiner,
      avancer(n) { f += n; pauseJusqua = performance.now() + 1100; dessiner(); },
      changer(nid) { id = nid; im = planche(id); im.addEventListener('load', dessiner); f = 0; dessiner(); }
    };
  }

  // Humain : en 3D temps réel si possible (forme et peau du scanner), sinon les images rendues.
  function avatar() {
    const p = (U() && U().S.profil) || {}, a = p.avatar || {};
    return { sexe: a.sexe || (p.sexe === 'F' ? 'f' : 'h'), peau: a.peau || null, forme: { corpulence: a.corpulence || 0, muscle: a.muscle || 0 } };
  }
  function humain(id, o) {
    o = o || {};
    if (window.CapHumain3D && window.CapHumain3D.ok()) {
      const av = avatar(), h3 = window.CapHumain3D.creer(Object.assign({ exo: id }, av, o));
      h3.el.classList.add('nv-humain');
      let fallback = null;
      h3.pret.catch(() => { const sp = sprite(id, o); fallback = sp; if (h3.el.parentNode) h3.el.parentNode.replaceChild(sp.el, h3.el); });
      return {
        el: h3.el, est3d: true,
        avancer: n => fallback ? fallback.avancer(n * 2) : h3.avancer(n),
        changer: nid => fallback ? fallback.changer(nid) : h3.changer(nid),
        arreter: () => { h3.arreter(); if (fallback) fallback.arreter(); },
        forme: f => h3.forme(f), peau: c => h3.peau(c), niveau: x => h3.niveau(x)
      };
    }
    return sprite(id, o);
  }

  // Règle fine (crans), glisser avec élan, aimantée sur chaque valeur
  function regle(o) {
    const cv = document.createElement('canvas'); cv.className = 'nv-regle'; cv.tabIndex = 0;
    cv.setAttribute('role', 'slider'); cv.setAttribute('aria-valuemin', o.min); cv.setAttribute('aria-valuemax', o.max);
    const ctx = cv.getContext('2d'), PX = 11; let pos = o.val, vel = 0, mode = 'repos', lx = 0, lt = 0, raf = 0, montre = null;
    const borne = v => Math.min(o.max, Math.max(o.min, v)), cale = v => borne(Math.round((v - o.min) / o.pas) * o.pas + o.min);
    function dessiner() {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), W = r.width || 320, H = 52;
      if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const cx = W / 2, n = Math.ceil(cx / PX) + 2, base = Math.round((pos - o.min) / o.pas);
      for (let k = base - n; k <= base + n; k++) {
        const v = o.min + k * o.pas; if (v < o.min - 1e-9 || v > o.max + 1e-9) continue;
        const x = cx + (v - pos) / o.pas * PX, d = Math.abs(x - cx) / cx, a = Math.max(0, 1 - d * d);
        const grand = k % 10 === 0, moyen = k % 5 === 0, hh = grand ? 22 : moyen ? 15 : 10;
        ctx.fillStyle = 'rgba(235,235,245,' + (0.18 + 0.5 * a) + ')';
        ctx.fillRect(Math.round(x) - 0.5, 30 - hh, 1, hh);
      }
      ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(cx) - 1, 2, 2, 32);
    }
    function maj() {
      const v = cale(pos);
      if (!cv.isConnected) return;
      if (v !== montre) { const avant = montre; montre = v; cv.setAttribute('aria-valuenow', v); cv.setAttribute('aria-valuetext', fr(v, o.dec) + ' ' + o.unite); if (avant !== null) { vib(2); o.change(v, (v - avant) / o.pas); } else o.change(v, 0); }
    }
    function anim(t) {
      raf = 0; if (!cv.isConnected) return; // question suivante : l'ancienne règle s'arrête
      if (mode === 'elan') { const dt = Math.min(32, t - (lt || t)); lt = t; pos += vel * dt; vel *= Math.pow(0.995, dt); if (pos <= o.min || pos >= o.max) { pos = borne(pos); vel = 0; } if (Math.abs(vel) < o.pas * 0.001) mode = 'cale'; }
      if (mode === 'cale') { const c = cale(pos); pos += (c - pos) * 0.3; if (Math.abs(c - pos) < o.pas * 0.01) { pos = c; mode = 'repos'; } }
      maj(); dessiner(); if (mode !== 'repos' && mode !== 'glisse') raf = requestAnimationFrame(anim);
    }
    const relance = () => { if (!raf) raf = requestAnimationFrame(anim); };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); mode = 'glisse'; lx = e.clientX; lt = performance.now(); vel = 0; });
    cv.addEventListener('pointermove', e => {
      if (mode !== 'glisse') return; const t = performance.now(), dx = e.clientX - lx;
      pos = borne(pos - dx / PX * o.pas); const dt = Math.max(1, t - lt); vel = vel * 0.6 + (-dx / PX * o.pas / dt) * 0.4; lx = e.clientX; lt = t; maj(); dessiner();
    });
    const fin = () => { if (mode !== 'glisse') return; mode = Math.abs(vel) > o.pas * 0.004 ? 'elan' : 'cale'; lt = 0; relance(); };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
    cv.addEventListener('keydown', e => { const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0; if (d) { e.preventDefault(); pos = cale(pos + d * o.pas); maj(); dessiner(); } });
    setTimeout(() => { maj(); dessiner(); }, 0);
    return { el: cv, val: () => cale(pos), fixer(v) { pos = cale(v); maj(); dessiner(); }, dessiner };
  }

  // ---------------------------------------------------------------- calculs
  // Qualité du geste montrée par l'humain (0 → il force à peine, 1 → mouvement complet au niveau avancé)
  function qualite(ex, v) {
    const p = (U() && U().S.profil) || {}, s = p.sexe === 'F' ? ex.lvl.f : ex.lvl.h;
    const x = ex.rel ? v / (p.poids || 75) : v;
    return !x ? 0 : Math.min(1, x / s[1]);
  }
  function niveauDe(ex, v, p) {
    if (v === null || v === undefined) return null;
    const s = p.sexe === 'F' ? ex.lvl.f : ex.lvl.h;
    const x = ex.rel ? (p.poids ? v / p.poids : null) : v;
    if (x === null) return null;
    return x >= s[1] ? 3 : x >= s[0] ? 2 : 1;
  }
  function prescription(ex, v, p) {
    if (v === null || v === undefined) return null;
    if (ex.id === 'souleve_terre') { const kg = Math.max(20, Math.round(v * 0.75 / 2.5) * 2.5); return v ? '5 × 5 à ' + fr(kg, kg % 1 ? 1 : 0) + ' kg' : null; }
    if (ex.id === 'tractions' && v < 3) return v === 0 ? 'Tractions négatives 3 × 4' : 'Tractions avec élastique 3 × 6';
    if (ex.id === 'dips' && v < 4) return 'Dips sur chaise 3 × 8';
    if (ex.id === 'pompes' && v < 5) return 'Pompes mains surélevées 3 × 8';
    return '3 × ' + Math.max(2, Math.round(v * 0.7));
  }
  function calculer(rep, p) {
    const lignes = EXOS.map(ex => ({ ex, v: rep[ex.id], n: niveauDe(ex, rep[ex.id], p), pr: prescription(ex, rep[ex.id], p) }));
    const ns = lignes.map(l => l.n).filter(Boolean).sort();
    const global = ns.length ? ns[Math.floor((ns.length - 1) / 2)] : null; // médiane basse : prudent
    return { lignes, global };
  }
  // Pour la séance guidée : cible tirée du dernier test, si l'exercice en fait partie
  function cible(idExo) {
    const t = ((U() && U().S.profil) || {}).testNiveau; if (!t || !t.rep) return null;
    const ex = EXOS.find(e => e.prog.indexOf(idExo) >= 0); if (!ex) return null;
    return prescription(ex, t.rep[ex.id], U().S.profil || {});
  }
  // Animation 3D pour chacun des exercices de la bibliothèque : d'abord l'exercice exact, sinon son type de mouvement.
  const ANIM_ID = {
    squat_barre: 'squat_barre', front_squat: 'squat_barre', fente_barre: 'fentes', good_morning_barre: 'souleve_terre', sdt_sumo: 'souleve_terre',
    pont_fessier: 'pont_fessier', hip_thrust: 'pont_fessier', pont_haltere: 'pont_fessier', pont_unilat: 'pont_fessier', pont_banc: 'pont_fessier', curl_serviette: 'pont_fessier',
    rdl_unilat: 'souleve_terre', swing_haltere: 'souleve_terre', hyperextension: 'souleve_terre',
    dc_halteres: 'developpe_couche', dc_sol: 'developpe_couche', dc_barre: 'developpe_couche', dc_machine: 'developpe_couche', dc_elastique: 'developpe_couche',
    di_halteres: 'developpe_couche', di_barre: 'developpe_couche', di_machine: 'developpe_couche', ecarte_halteres: 'developpe_couche',
    pompes_pieds: 'pompes', pompes_el: 'pompes', pompes_piquees: 'pompes', pompes_piquees_banc: 'pompes', pompes_diamant: 'pompes',
    dips: 'dips', dips_chaise: 'dips', releve_jambes: 'tractions',
    crunch: 'crunch', dead_bug: 'crunch', hollow: 'crunch', russian_twist: 'crunch',
    jumping_jacks: 'jumping_jacks', corde: 'jumping_jacks', burpees: 'jumping_jacks', squat_saute: 'squat', fente_sautee: 'fentes'
  };
  const ANIM_PAT = { squat: 'squat', hinge: 'souleve_terre', lunge: 'fentes', push_h: 'pompes', push_inc: 'developpe_couche', push_v: 'developpe_militaire',
    pull_h: 'rowing', pull_v: 'tractions', ischios: 'pont_fessier', epaules_lat: 'elevations_laterales', bras_flex: 'curl', bras_ext: 'extension_triceps',
    mollets: 'mollets', core: 'gainage' };
  const animPour = (idExo, pattern) => {
    if (!idExo) return null;
    if (ANIM_ID[idExo]) return ANIM_ID[idExo];
    if (EXOS.some(e => e.id === idExo)) return idExo;
    return ANIM_PAT[pattern] || null; // cardio (marche, vélo, course…) : pas d'animation
  };
  const spritePour = idExo => { const ex = EXOS.find(e => e.id === idExo || e.prog.indexOf(idExo) >= 0); return ex ? ex.id : null; };

  // ---------------------------------------------------------------- écran
  function ouvrir() {
    const ui = U(), h = ui.h, p = ui.S.profil || {};
    const ancien = (p.testNiveau && p.testNiveau.rep) || {};
    const rep = {}; let i = 0;
    EXOS.forEach(e => planche(e.id)); // préchargement
    const scr = h('div', { class: 'nv', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Test de niveau' });
    const retour = h('button', { class: 'nv-rond press', type: 'button', 'aria-label': 'Retour', html: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
    const barres = h('div', { class: 'nv-prog' }, EXOS.map(() => h('i')));
    const titre = h('h2', { class: 'nv-q', 'aria-live': 'polite' });
    const scene = h('div', { class: 'nv-scene' });
    const nombre = h('b', { class: 'nv-n num' }), unite = h('small', { class: 'nv-u' });
    const valeur = h('div', { class: 'nv-val' }, nombre, unite);
    const zoneRegle = h('div', { class: 'nv-zr' });
    const suivant = h('button', { class: 'nv-go press', type: 'button' }, 'Continuer');
    const passe = h('button', { class: 'nv-passe', type: 'button' }, 'Je ne sais pas');
    const corps = h('div', { class: 'nv-corps' }, titre, scene, valeur, zoneRegle);
    scr.append(h('header', { class: 'nv-haut' }, retour, barres, h('span', { style: 'width:40px' })), corps, h('div', { class: 'nv-bas' }, suivant, passe));
    document.body.appendChild(scr);
    const fermer = () => { document.removeEventListener('keydown', esc); scr.classList.add('sort'); setTimeout(() => scr.remove(), 360); };
    const esc = e => { if (e.key === 'Escape') fermer(); };
    document.addEventListener('keydown', esc);

    let hum = null, rg = null, tour = 0, dernier = '';
    const orbe = h('div', { class: 'nv-orbe', 'aria-hidden': 'true' }); scene.appendChild(orbe);
    // chiffres qui roulent avec un flou (seuls ceux qui changent bougent)
    function chiffres(txt, sens) {
      const avant = dernier; dernier = txt;
      if (avant.length !== txt.length || !sens || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { nombre.textContent = txt; return; }
      nombre.textContent = '';
      [...txt].forEach((c, k) => { const sp = h('span', { class: 'ch' }, c); nombre.appendChild(sp);
        if (c !== avant[k] && sp.animate) sp.animate([{ transform: 'translateY(' + (sens > 0 ? 38 : -38) + '%)', filter: 'blur(4px)', opacity: 0.25 }, { transform: 'none', filter: 'blur(0)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' }); });
    }
    function question(sens) {
      const ex = EXOS[i];
      [].forEach.call(barres.children, (b, k) => b.classList.toggle('on', k <= i));
      titre.textContent = ex.q; titre.classList.remove('entre'); void titre.offsetWidth; titre.classList.add('entre');
      // fondu : l'humain disparaît, change d'exercice, réapparaît
      if (!hum) { hum = humain(ex.id); scene.appendChild(hum.el); hum.el.classList.add('entre'); }
      else if (hum.est3d) {
        const hh = hum, jeton = ++tour; hh.el.classList.remove('entre'); hh.el.classList.add('part');
        orbe.classList.remove('on'); void orbe.offsetWidth; orbe.classList.add('on');
        setTimeout(() => { if (jeton !== tour) return; hh.changer(ex.id); hh.el.classList.remove('part'); void hh.el.offsetWidth; hh.el.classList.add('entre'); }, 620);
      }
      else { const vieux = hum; hum = humain(ex.id); scene.appendChild(hum.el); hum.el.classList.add('entre'); vieux.el.classList.add('part'); setTimeout(() => { vieux.arreter(); vieux.el.remove(); }, 420); }
      const v0 = rep[ex.id] !== undefined && rep[ex.id] !== null ? rep[ex.id] : ancien[ex.id] !== undefined && ancien[ex.id] !== null ? ancien[ex.id] : ex.dep;
      unite.textContent = ex.unite;
      zoneRegle.textContent = '';
      rg = regle({ min: ex.min, max: ex.max, pas: ex.pas, val: v0, dec: ex.dec, unite: ex.unite, change: (v, d) => {
        chiffres(fr(v, v % 1 ? 1 : 0), d ? Math.sign(d) : 0);
        if (d && hum) hum.avancer(d * (ex.pas >= 2 ? 0.75 : 1)); // l'humain avance avec la règle
        if (hum && hum.niveau) hum.niveau(qualite(ex, v));    // et son mouvement s'améliore avec le nombre
      } });
      if (hum && hum.niveau) hum.niveau(qualite(ex, v0));
      rg.el.setAttribute('aria-label', ex.q);
      zoneRegle.appendChild(rg.el);
      retour.setAttribute('aria-label', i ? 'Question précédente' : 'Fermer');
      setTimeout(() => rg.el.focus({ preventScroll: true }), 80);
    }
    function avancer(val) {
      rep[EXOS[i].id] = val;
      if (i < EXOS.length - 1) { i++; question(1); } else resultat();
    }
    suivant.addEventListener('click', () => avancer(rg.val()));
    passe.addEventListener('click', () => avancer(null));
    retour.addEventListener('click', () => { if (i > 0 && !scr.querySelector('.nv-res')) { i--; question(-1); } else fermer(); });

    function resultat() {
      const r = calculer(rep, p);
      if (hum) { hum.arreter(); hum.el.remove(); hum = null; }
      corps.textContent = ''; scr.querySelector('.nv-bas').remove(); barres.remove();
      const lignes = r.lignes.map(l => h('li', { class: 'nv-l' + (l.v === null || l.v === undefined ? ' vide' : '') },
        h('canvas', { class: 'nv-mini', 'data-ex': l.ex.id, 'aria-hidden': 'true' }),
        h('span', { class: 'nv-lt' }, h('b', null, l.ex.q.replace(/^Combien de | en une série \?| sans charge d’affilée \?|^Ton max au | sur une répétition \?/g, '').replace(/^./, c => c.toUpperCase())),
          h('small', null, l.v === null || l.v === undefined ? 'Pas de réponse' : fr(l.v, l.v % 1 ? 1 : 0) + ' ' + l.ex.unite + (l.n ? ' · ' + NOMS[l.n] : ''))),
        h('span', { class: 'nv-pr' }, l.pr || '—')));
      const res = h('div', { class: 'nv-res' },
        h('p', { class: 'nv-k' }, 'Ton niveau'),
        h('h2', { class: 'nv-glob' }, r.global ? NOMS[r.global] : 'Pas assez de réponses'),
        h('p', { class: 'nv-ex' }, r.global ? 'Calculé sur tes réponses, avec des repères adaptés à ton sexe et à ton poids. À droite : ton point de départ en séance (environ 70 % de ton maximum).' : 'Réponds à au moins un exercice pour que Cap calcule ton niveau.'),
        h('ol', { class: 'nv-liste' }, lignes));
      corps.appendChild(res);
      // petites vignettes : première image de chaque exercice
      res.querySelectorAll('.nv-mini').forEach(c => { const im = planche(c.dataset.ex), go = () => { c.width = c.height = 96; c.getContext('2d').drawImage(im, 0, 0, TAILLE, TAILLE, 0, 0, 96, 96); }; if (im.complete && im.naturalWidth) go(); else im.addEventListener('load', go); });
      const bas = h('div', { class: 'nv-bas' });
      if (r.global) bas.appendChild(h('button', { class: 'nv-go blanc press', type: 'button', onclick: async () => {
        try { await ui.saveProfil({ niveau: CLES[r.global], testNiveau: { rep, date: new Date().toISOString(), global: CLES[r.global] } }); ui.toast('Niveau appliqué à ton programme'); } catch (e) { ui.toast('Échec, réessaie'); return; }
        fermer();
      } }, 'Appliquer à mon programme'));
      bas.appendChild(h('button', { class: 'nv-passe', type: 'button', onclick: fermer }, r.global ? 'Plus tard' : 'Fermer'));
      scr.appendChild(bas);
      // Palier franchi : la carte de niveau (ancien → nouveau), puis le détail ci-dessus
      if (r.global && window.CapPalier) {
        const num = { debutant: 1, intermediaire: 2, avance: 3 }, avant = num[(p.testNiveau && p.testNiveau.global) || p.niveau];
        const n = r.lignes.filter(l => l.v !== null && l.v !== undefined).length;
        window.CapPalier.ouvrir({ etiquette: 'NIVEAU', avant: avant || '–', apres: r.global, titre: 'NIVEAU', grand: NOMS[r.global], sous: 'Test de niveau',
          texte: [n + ' exercice' + (n > 1 ? 's' : '') + ' sur ' + EXOS.length + ' pris en compte.', 'Tes charges de départ sont prêtes.'] });
      }
    }
    question(0);
  }

  window.CapNiveau = { ouvrir, sprite, humain, avatar, cible, spritePour, animPour, calculer, EXOS };
})();
