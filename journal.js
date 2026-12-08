/* Cap — journal alimentaire, scan photo, eau, activités, progrès, coach.
 * S'appuie sur CapUI (app.js) pour l'interface commune et sur CapEngine pour chaque chiffre. */
(function () {
  'use strict';
  const E = window.CapEngine, F = window.CapFoods, AI = window.CapAI;
  let U = null, jour = null, assets = null, coachHist = [], plageProgres = 90;
  const J = {};

  J.init = async () => {
    U = window.CapUI; jour = U.dayId();
    if (window.claude && window.claude.use) { try { assets = await window.claude.use('assets'); } catch (e) { assets = null; } if (assets) U.refresh(); }
  };
  const h = (...a) => U.h(...a), icon = (...a) => U.icon(...a), fr = (...a) => U.fr(...a);
  const S = () => U.S;
  const eurC = v => fr(Math.round(v)) + ' €';
  const today = () => U.dayId();
  const shift = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return U.dayId(x); };
  const longDate = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  // ================================================================ Données du journal
  function journal(d) {
    const j = S().journaux[d] || {};
    return { date: d, items: (j.items || []).map((it, i) => Object.assign(E.normEntree(it), { id: it.id || ('v' + i) })), eauMl: Number(j.eauMl) || 0, activites: (j.activites || []).slice() };
  }
  async function saveJournal(d, j) {
    const doc = { date: d, items: j.items.map(it => { const o = {}; Object.keys(it).forEach(k => { if (it[k] !== null && it[k] !== undefined) o[k] = it[k]; }); return o; }), eauMl: j.eauMl || 0, activites: j.activites || [] };
    S().journaux[d] = doc;
    await U.put('repas', d, doc);
    U.refresh();
  }
  const poidsActuel = () => { const t = E.tendance(S().pesees).dernier; return t ? t.poids : (S().profil || {}).poids; };
  const regime = () => (S().profil || {}).regime || 'omnivore';
  function tousAliments() {
    const perso = S().perso.map(a => ({ id: a.id, n: a.n, cat: 'Mes aliments', k: a.k, p: a.p, c: a.c, f: a.f, portion: a.portion || 100, portionLabel: a.portionLabel || '1 portion', tags: [], src: 'perso' }));
    const rec = S().recettes.map(r => ({ id: r.id, n: r.n, cat: 'Mes recettes', k: r.k, p: r.p, c: r.c, f: r.f, portion: 1, portionLabel: '1 portion', tags: [], src: 'recette' }));
    return F.BASE.concat(perso, rec);
  }
  const cle = al => (al.src === 'perso' ? 'p:' : al.src === 'recette' ? 'r:' : 'b:') + al.id;
  const estFavori = al => (S().prefs.favoris || []).indexOf(cle(al)) >= 0;
  async function basculerFavori(al) { const f = (S().prefs.favoris || []).slice(); const i = f.indexOf(cle(al)); if (i >= 0) f.splice(i, 1); else f.push(cle(al)); await U.savePrefs({ favoris: f }); }
  function budget(d, dt) {
    return E.budgetJour({ phys: physOk(d), perso: objectifsJour(d), prefs: S().prefs, journal: journal(dt), veille: journal(shift(dt, -1)) });
  }

  // ================================================================ Petits composants
  function ring(ratio, size, stroke, color, label, key) {
    const r = (size - stroke) / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, ratio || 0));
    if (key) {
      const prev = U.derniers['ring-' + key]; U.derniers['ring-' + key] = v;
      if (prev !== undefined && prev !== v && !U.reduced() && v > 0) {
        const el = ring(prev || 0.0001, size, stroke, color, label);
        requestAnimationFrame(() => requestAnimationFrame(() => { const c = el.querySelectorAll('circle')[1]; if (c) c.setAttribute('stroke-dasharray', (C * v).toFixed(1) + ' ' + C.toFixed(1)); }));
        return el;
      }
    }
    return h('span', { class: 'ringw', style: 'width:' + size + 'px;height:' + size + 'px', html: '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" role="img" aria-label="' + (label || Math.round(v * 100) + ' %') + '"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="var(--fill-2)" stroke-width="' + stroke + '"/>' + (v > 0 ? '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + stroke + '" stroke-linecap="round" stroke-dasharray="' + (C * v).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')" style="transition:stroke-dasharray .45s var(--ease)"/>' : '') + '</svg>' });
  }
  function seg(options, value, onPick, label) {
    const wrap = h('div', { class: 'seg seg-simple', role: 'radiogroup', 'aria-label': label || '' });
    options.forEach(([v, t]) => wrap.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'on' : '', onclick: e => { wrap.querySelectorAll('button').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); onPick(v); } }, t)));
    return wrap;
  }
  function interrupteur(label, sub, on, onChange) {
    const b = h('button', { class: 'cell', type: 'button', role: 'switch', 'aria-checked': String(!!on), onclick: () => onChange(!on) }, h('span', { class: 'lbl' }, label, sub ? h('small', null, sub) : null), h('span', { class: 'switch' + (on ? ' on' : '') }, h('i')));
    return b;
  }
  const slotSeg = (val, onPick) => seg(E.ORDRE_CRENEAUX.map(k => [k, ({ petitdej: 'Matin', dejeuner: 'Midi', collation: 'Collation', diner: 'Soir' })[k]]), val, onPick, 'Repas');
  function numInput(id, val, ph, onInput, mode) {
    const i = h('input', { id, inputmode: mode || 'decimal', autocomplete: 'off', placeholder: ph || '', value: val === null || val === undefined ? '' : String(val).replace('.', ',') });
    i.addEventListener('input', () => { const v = parseFloat(i.value.replace(/\s/g, '').replace(',', '.')); onInput(isFinite(v) ? v : null); });
    return i;
  }

  // ================================================================ Accueil nutrition
  // Mise en page : titre, carte calories + macros, carte eau (10 verres), journal en fil chronologique.
  const DEFAUT_OBJ = { kcal: 1850, p: 150, c: 200, f: 50 };
  const EAU_VERRE = 250; // objectif d'eau : selon le poids (E.objectifEau, 30 ml par kg), en verres de 25 cl
  const DATE_OBJ = '2027-01-31', POIDS_OBJ = 64;
  const COUL = { p: '#a99cd6', c: '#8fbfbc', f: '#d9b073', eau: '#9fc3dc' };
  const HEURE_DEF = { petitdej: '08:00', dejeuner: '12:30', collation: '16:30', diner: '20:00' };
  const SVG = {
    petitdej: '<path d="M4 9h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v3M12 3v3"/>',
    dejeuner: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3.5"/><path d="M2.5 4v5.5M2.5 9.5v10.5M21.5 4c-1.5 1-2 3-2 5.5h2V20"/>',
    collation: '<path d="M12 7c-1-2.5-3-3-4.5-3 0 2 1 3.5 4.5 3z"/><path d="M12 7c-2.2-1.4-6.5-1-7 3.5-.5 5 2.6 9.5 5 9.5 1 0 1.3-.5 2-.5s1 .5 2 .5c2.4 0 5.5-4.5 5-9.5C18.5 6 14.2 5.6 12 7z"/>',
    diner: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
    code: '<path d="M4 6v12M7 6v12M10.5 6v12M13 6v12M16.5 6v12M20 6v12" stroke-width="1.6"/>',
    etiquette: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7.5h8M8 11h8M8 14.5h5"/>',
    galerie: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>',
    verre: '<path class="v-eau" d="M7.2 10.5h9.6l-.95 9.2a1.6 1.6 0 0 1-1.6 1.4H9.75a1.6 1.6 0 0 1-1.6-1.4z"/><path class="v-tour" d="M5.6 3.5h12.8l-1.75 16.4a1.8 1.8 0 0 1-1.8 1.6H9.15a1.8 1.8 0 0 1-1.8-1.6z"/>'
  };
  const ico = (n, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); s.innerHTML = SVG[n] || ''; return s; };
  const objectifsJour = d => {
    const o = (d.p && d.p.objectifsPerso) || DEFAUT_OBJ;
    return E.validerObjectifsPerso(o, d.phys && d.phys.ok ? d.phys : null).ok ? o : DEFAUT_OBJ;
  };
  const physOk = d => (d.phys && d.phys.ok ? d.phys : null);
  const litres = ml => (ml / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  // Compteur qui monte depuis sa dernière valeur (depuis 0 à la première ouverture)
  const compteur = (cle, val, fmt) => { if (U.derniers[cle] === undefined && !U.reduced()) U.derniers[cle] = 0; return U.nombre(cle, val, fmt); };
  // Barre qui se remplit depuis sa dernière valeur
  function barre(cle, ratio, cls) {
    const v = Math.max(0, Math.min(1, ratio || 0)), k = 'bar-' + cle;
    const prev = U.derniers[k]; U.derniers[k] = v;
    const i = h('i', { style: 'width:' + ((prev === undefined || U.reduced() ? v : prev) * 100).toFixed(1) + '%' });
    if (prev !== v && !U.reduced()) requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = (v * 100).toFixed(1) + '%'; }));
    return h('div', { class: 'nb-bar' + (cls ? ' ' + cls : ''), role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(v * 100)) }, i);
  }

  // Aujourd'hui, style Cal AI (appelé par accueil.js) : en-tête, semaine, calories et macros, eau, repas du jour
  J.enTeteNutrition = (d, droite) => {
    const t = today();
    if (jour > t) jour = t;
    const titre = jour === t ? 'Aujourd’hui' : jour === shift(t, -1) ? 'Hier' : longDate(jour).replace(/^./, c => c.toUpperCase());
    return h('header', { class: 'nb-tete' },
      h('div', { style: 'min-width:0' }, h('h1', null, h('button', { class: 'nb-titre', type: 'button', 'aria-label': titre + ', changer de jour', onclick: () => calendrier() }, titre)),
        h('p', null, window.CapPoids ? h('button', { class: 'nb-poids', type: 'button', 'aria-label': sousTitre(d) + ', ouvrir le suivi du poids', onclick: () => window.CapPoids.ouvrir() }, sousTitre(d), icon('chev')) : sousTitre(d))),
      droite ? h('div', { class: 'nb-tete-d' }, droite) : null);
  };
  J.blocNutrition = d => {
    const out = [], t = today();
    if (jour > t) jour = t;
    out.push(semaine(d));
      if (jour !== t) out.push(h('div', { class: 'nb-note' }, h('span', null, 'Tu modifies le journal du ' + longDate(jour) + '.'), h('button', { class: 'link', type: 'button', onclick: () => { jour = t; U.refresh(); } }, 'Revenir')));
      if (!physOk(d) && !(d.p && d.p.objectifsPerso)) out.push(h('div', { class: 'nb-note' }, h('span', null, 'Objectifs par défaut : 1 850 kcal, 150 g de protéines.'), h('button', { class: 'link', type: 'button', onclick: () => U.startOnboarding(Object.assign({}, S0.profil), { only: U.missingSteps(), fresh: true }) }, 'Compléter')));
    const b = budget(d, jour), j = journal(jour);
    out.push(carteKcal(d, b), window.CapGourde ? carteGourde(j) : carteVerres(j), window.CapEffort ? carteEffort() : null, filJournal(d, j));
    return out;
  };
  // « 66,2 kg → 64 kg · J-56 » : poids réel (dernière pesée ou profil), objectif au 31 janvier 2027
  function sousTitre(d) {
    const p = d.p || {}, kg = poidsActuel();
    const cible = p.objectif && p.objectif !== 'maintenir' && p.cible ? p.cible : POIDS_OBJ;
    const jRest = Math.ceil((new Date(DATE_OBJ + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
    return (kg ? fr(kg, 1) + ' kg' : 'Poids ?') + ' → ' + fr(cible, Number.isInteger(cible) ? 0 : 1) + ' kg' + (jRest >= 0 ? ' · J-' + jRest : '');
  }
  // Style Cal AI : grande carte calories avec anneau, puis une carte par macro avec son anneau
  function carteKcal(d, b) {
    const reste = b.restant, t = b.totaux, m = b.macros, simple = !!(S().profil || {}).modeSimple;
    // Anneaux : à la première ouverture ils se remplissent depuis zéro
    if (!U.reduced()) ['kcal-' + jour, 'mac-p' + jour, 'mac-c' + jour, 'mac-f' + jour].forEach(k => { if (U.derniers['ring-' + k] === undefined) U.derniers['ring-' + k] = 0; });
    const kcal = h('section', { class: 'nb-carte ca-kcal' },
      h('div', { style: 'min-width:0' }, h('b', { class: 'nb-gros' }, compteur('kcal-reste-' + jour, Math.abs(reste), v => fr(Math.round(v)))), h('span', { class: 'nb-leg' }, reste >= 0 ? 'Calories restantes' : 'Calories en trop'), h('span', { class: 'ca-sous' }, fr(b.mange) + ' / ' + fr(b.total) + ' kcal')),
      h('span', { class: 'ca-anneau' }, ring(b.total ? b.mange / b.total : 0, 104, 9, reste < 0 ? 'var(--bad)' : 'var(--nb-noir)', Math.round(b.mange / (b.total || 1) * 100) + ' % de l’objectif', 'kcal-' + jour), h('span', { class: 'ca-centre' }, icon('flame'))));
    const mac = (k, lbl, have, goal, ic) => {
      const r = Math.round(goal - have);
      return h('div', { class: 'nb-carte ca-mac' },
        h('b', { class: 'ca-mac-v' }, compteur('mac-' + k + jour, Math.abs(r), v => fr(Math.round(v)) + ' g')),
        h('span', { class: 'ca-mac-l' }, lbl + (r >= 0 ? ' restants' : ' en trop')),
        h('span', { class: 'ca-anneau petit' }, ring(goal ? have / goal : 0, 62, 6, COUL[k], Math.round(have) + ' g sur ' + goal + ' g', 'mac-' + k + jour), h('span', { class: 'ca-centre', style: 'color:' + COUL[k] }, icon(ic))));
    };
    return h('div', { class: 'ca-bloc' }, kcal,
      h('div', { class: 'ca-macs' + (simple ? ' simple' : '') }, mac('p', 'Protéines', t.p, m.prot, 'dumbbell'), simple ? null : mac('c', 'Glucides', t.c, m.glu, 'bolt'), simple ? null : mac('f', 'Lipides', t.f, m.lip, 'drop')));
  }
  // Bande des 7 derniers jours : cercle pointillé = rien de noté, anneau = part de l'objectif
  function semaine(d) {
    const t = today(), fin = jour < shift(t, -6) ? shift(jour, 3) : t, jours = [];
    for (let i = 6; i >= 0; i--) jours.push(shift(fin, -i));
    const cible = E.cibleJour(physOk(d), objectifsJour(d)).kcal;
    return h('div', { class: 'ca-semaine', role: 'group', 'aria-label': 'Choisir un jour' }, jours.map(id => {
      const dt = new Date(id + 'T12:00'), jj = S().journaux[id], kc = jj && (jj.items || []).length ? E.totaux(jj.items).k : null;
      return h('button', { class: 'ca-jour press' + (id === jour ? ' on' : ''), type: 'button', disabled: id > t, 'aria-pressed': String(id === jour), 'aria-label': longDate(id) + (kc === null ? ', rien de noté' : ', ' + kc + ' kcal'), onclick: () => { jour = id; U.refresh(); } },
        h('small', null, dt.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').slice(0, 3)),
        h('span', { class: 'ca-jour-r' + (kc === null ? ' vide' : '') }, kc === null ? null : ring(cible ? kc / cible : 1, 36, 3, kc > cible * 1.05 ? 'var(--bad)' : 'var(--nb-noir)'), h('b', null, String(dt.getDate()))));
    }));
  }
  // Gourde animée (gourde.js) : un toucher sur la goutte ajoute 25 cl, l'eau monte tout de suite, l'enregistrement suit.
  // La même gourde est gardée d'un affichage à l'autre : l'eau continue de bouger au lieu de repartir de zéro.
  let gourde = null;
  // Accès à la page Effort : score du jour (minutes notées sur 90) et petite onde bleue
  function carteEffort() {
    let r;
    try { r = window.CapEffort.resume(); } catch (e) { return null; }
    const onde = sgn => { let d = ''; for (let x = 0; x <= 112; x += 4) d += (d ? 'L' : 'M') + x + ' ' + (17 + sgn * 9 * Math.sin(Math.PI * x / 112) * Math.sin(x / 9)).toFixed(1); return d; };
    return h('button', { class: 'ef-tuile press', type: 'button', 'aria-label': 'Effort : ' + r.score + ' %, objectif ' + r.objectif + ' %. Ouvrir la page Effort', onclick: () => window.CapEffort.ouvrir(jour) },
      h('span', { class: 'ef-tuile-v' }, h('span', null, 'Effort'), h('b', null, r.score + ' %'), h('small', null, r.minutes + ' min · objectif ' + r.objectif + ' %')),
      h('span', { html: '<svg class="ef-mini" viewBox="0 0 112 34" aria-hidden="true"><path d="' + onde(1) + '"/><path d="' + onde(-1) + '"/></svg>' }), icon('chev'));
  }
  function carteGourde(j) {
    const obj = E.objectifEau(poidsActuel()), cap = Math.max(1000, Math.round(obj / 500) * 500);
    const setE = async v => { const jj = journal(jour); const avant = jj.eauMl; jj.eauMl = Math.max(0, v); try { await saveJournal(jour, jj); if (avant < obj && jj.eauMl >= obj && window.CapSon) window.CapSon.jouer('objectif'); } catch (e) { U.toast('Échec, réessaie'); } };
    if (!gourde) gourde = window.CapGourde.creer({ capacite: cap, volume: j.eauMl, pas: EAU_VERRE, libelleAjout: 'Ajouter un verre de 25 cl', onAjout: () => setE(journal(jour).eauMl + EAU_VERRE) });
    gourde.regler(j.eauMl, cap);
    const pct = Math.min(100, Math.round(j.eauMl / obj * 100));
    return h('section', { class: 'nb-carte nb-eau gd-carte' },
      gourde.el,
      h('div', { class: 'gd-infos' },
        h('span', { class: 'gd-k' }, icon('drop'), 'Eau'),
        h('b', { class: 'gd-v' }, compteur('eau-' + jour, j.eauMl, v => litres(Math.round(v / 10) * 10)), h('small', null, ' L')),
        h('span', { class: 'gd-s' }, 'sur ' + litres(obj) + ' L · ' + pct + ' %'),
        h('button', { class: 'gd-moins press', type: 'button', disabled: !j.eauMl, 'aria-label': 'Retirer un verre de 25 cl', onclick: () => setE(j.eauMl - EAU_VERRE) }, icon('minus'), '25 cl')));
  }
  function carteVerres(j) {
    const EAU_OBJ = E.objectifEau(poidsActuel()), EAU_VERRES = Math.ceil(EAU_OBJ / EAU_VERRE);
    const ml = j.eauMl, plein = Math.min(EAU_VERRES, Math.floor(ml / EAU_VERRE));
    const setE = async v => { const jj = journal(jour); const avant = jj.eauMl; jj.eauMl = Math.max(0, v); try { await saveJournal(jour, jj); if (avant < EAU_OBJ && jj.eauMl >= EAU_OBJ && window.CapSon) window.CapSon.jouer('objectif'); } catch (e) { U.toast('Échec, réessaie'); } };
    const verres = [];
    for (let i = 0; i < EAU_VERRES; i++) {
      const on = i < plein;
      verres.push(h('button', { type: 'button', class: 'nb-verre press' + (on ? ' on' : ''), style: '--i:' + i, 'aria-pressed': String(on), 'aria-label': 'Verre ' + (i + 1) + ' sur ' + EAU_VERRES,
        onclick: () => setE(on && i === plein - 1 ? i * EAU_VERRE : (i + 1) * EAU_VERRE) }, ico('verre')));
    }
    return h('section', { class: 'nb-carte nb-eau' },
      h('div', { class: 'nb-eau-h' },
        h('span', { class: 'nb-eau-i' }, icon('drop')), h('b', null, 'Eau'),
        h('span', { class: 'nb-eau-t' }, compteur('eau-' + jour, ml, v => litres(Math.round(v / 10) * 10)), ' / ' + litres(EAU_OBJ) + ' L'),
        h('button', { class: 'nb-plus press', type: 'button', 'aria-label': 'Ajouter un verre de 25 cl', onclick: () => setE(ml + EAU_VERRE) }, icon('plus'))),
      h('div', { class: 'nb-verres', role: 'group', 'aria-label': 'Verres de 25 cl', style: 'grid-template-columns:repeat(' + (EAU_VERRES > 10 ? Math.ceil(EAU_VERRES / 2) : EAU_VERRES) + ',minmax(0,1fr))' }, verres));
  }
  function filJournal(d, j) {
    const t = today(), O = E.ORDRE_CRENEAUX;
    const pleins = O.filter(sl => j.items.some(it => it.slot === sl));
    let prochain = null;
    if (jour === t) {
      const start = pleins.length ? Math.max.apply(null, pleins.map(s => O.indexOf(s))) + 1 : O.indexOf(E.creneauParHeure(new Date()));
      prochain = O[start] || null;
    }
    const cartes = [];
    O.forEach(sl => {
      const items = j.items.filter(it => it.slot === sl);
      if (items.length) cartes.push(carteRepas(sl, items, cartes.length));
      else if (sl === prochain) cartes.push(repasPrevu(sl, cartes.length));
    });
    const tot = E.totaux(j.items).k;
    return h('section', { class: 'nb-journal' },
      h('div', { class: 'nb-sec-h' }, h('h2', null, jour === t ? 'Repas du jour' : 'Repas'), pleins.length ? h('span', null, pleins.length + ' repas · ' + fr(tot) + ' kcal') : null),
      cartes.length ? h('div', { class: 'ca-repas-l' }, cartes) : h('div', { class: 'nb-carte ca-vide' }, h('b', null, 'Rien de noté'), h('span', null, 'Touche le bouton scan pour ajouter ton premier repas.')));
  }
  const heureDe = (sl, items) => { const ts = items.map(x => x.ts).filter(Boolean).sort()[0]; return ts ? new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : HEURE_DEF[sl]; };
  function carteRepas(sl, items, i) {
    const tt = E.totaux(items), img = (items.find(x => x.img) || {}).img;
    const mac = (k, ic, v) => h('span', { class: 'ca-m' }, h('span', { style: 'color:' + COUL[k] }, icon(ic)), fr(v) + ' g');
    return h('button', { class: 'nb-carte ca-repas press', type: 'button', style: '--i:' + i, onclick: () => detailRepas(sl, items) },
      h('span', { class: 'ca-vignette' + (img ? ' photo' : '') }, img ? h('img', { src: img, alt: '' }) : ico(sl)),
      h('span', { class: 'ca-repas-c' },
        h('span', { class: 'ca-repas-t' }, h('b', null, E.CRENEAUX[sl]), h('time', null, heureDe(sl, items))),
        h('span', { class: 'ca-repas-a' }, items.map(x => x.n).join(', ')),
        h('span', { class: 'ca-repas-k' }, icon('flame'), h('b', null, fr(tt.k)), ' kcal'),
        h('span', { class: 'ca-repas-m' }, mac('p', 'dumbbell', tt.p), mac('c', 'bolt', tt.c), mac('f', 'drop', tt.f))));
  }
  function repasPrevu(sl, i) {
    return h('div', { class: 'ca-repas prevu', style: '--i:' + i },
      h('span', { class: 'ca-vignette' }, ico(sl)),
      h('span', { class: 'ca-repas-c' }, h('span', { class: 'ca-repas-t' }, h('b', null, E.CRENEAUX[sl]), h('time', null, HEURE_DEF[sl])), h('span', { class: 'ca-repas-a' }, 'Prévu')),
      h('button', { class: 'nb-ajout press', type: 'button', onclick: () => ajouterAliment(sl) }, icon('plus'), 'Ajouter'));
  }
  function detailRepas(sl, items) {
    let close;
    const tt = E.totaux(items);
    close = U.sheet(E.CRENEAUX[sl], [
      h('p', { class: 'muted sub' }, fr(tt.k) + ' kcal · P ' + fr(tt.p, 1) + ' g · G ' + fr(tt.c, 1) + ' g · L ' + fr(tt.f, 1) + ' g'),
      h('div', { class: 'panel flush' }, items.map(it => h('button', { class: 'cell', type: 'button', onclick: () => { close(); setTimeout(() => modifierEntree(it), 60); } },
        h('span', { class: 'lbl' }, it.n, h('small', null, (it.q ? (it.unit === 'portion' ? fr(it.q, 1) + ' portion · ' : fr(it.q) + ' g · ') : '') + 'P ' + fr(it.p) + ' · G ' + fr(it.c) + ' · L ' + fr(it.f) + (it.src === 'scan' ? ' · estimé par photo' : ''))),
        h('span', { class: 'val num', style: 'color:var(--ink);font-weight:600' }, fr(it.k)), icon('chev', 'chev')))),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => { close(); setTimeout(() => ajouterAliment(sl), 60); } }, icon('plus'), 'Ajouter un aliment')], { focus: false });
  }

  // ================================================================ Journal détaillé (Corps › Journal)
  J.viewJournal = d => {
    const out = [], t = today();
    if (jour > t) jour = t;
    const S0 = S();
    const right = null; // le coach est dans l'en-tête de Corps
    out.push(U.largeTitle(jour === t ? 'Journal' : (jour === shift(t, -1) ? 'Hier' : fr(new Date(jour + 'T12:00').getDate()) + ' ' + new Date(jour + 'T12:00').toLocaleDateString('fr-FR', { month: 'long' })), longDate(jour), right));
    out.push(h('h2', { class: 'jr-jour' }, jour === t ? 'Aujourd’hui' : jour === shift(t, -1) ? 'Hier' : longDate(jour)));
    if (d.corps) out.push(bandeSemaine(d));
    if (jour !== t) out.push(h('div', { class: 'note tint', style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' }, h('span', null, 'Tu modifies le journal du ' + longDate(jour) + '.'), h('button', { class: 'link', type: 'button', onclick: () => { jour = t; U.refresh(); } }, 'Revenir')));
    if (d.corps) {
      if (!d.phys || !d.phys.ok) out.push(h('div', { class: 'note' }, d.phys ? d.phys.message : ''), h('button', { class: 'btn', type: 'button', onclick: () => U.startOnboarding(Object.assign({}, S0.profil), { only: U.missingSteps(), fresh: true }) }, 'Compléter mes réponses'));
      else {
        const b = budget(d, jour), j = journal(jour);
        out.push(resumeJour(d, b));
        out.push(h('div', { class: 'jr-acts' }, h('button', { class: 'btn jr-repas', type: 'button', onclick: () => ajouterAliment() }, icon('plus'), 'Ajouter un repas'), AI.photoDispo() ? h('button', { class: 'btn secondary', type: 'button', 'aria-label': 'Scanner un plat', onclick: () => J.ecranScan(U.derive()) }, icon('camera')) : null));
        out.push(listeRepas(d, j));
        out.push(h('section', { class: 'jr-autres', 'aria-label': 'Eau et activité' }, ligneEau(j), ligneActivite(d, j)));
      }
    }
    return out;
  };
  function bandeSemaine(d) {
    const t = today();
    const fin = jour < shift(t, -6) ? shift(jour, 3) : t;
    const days = []; for (let i = 6; i >= 0; i--) days.push(shift(fin, -i));
    const cible = d.phys && d.phys.ok ? E.cibleJour(d.phys, d.p.objectifsPerso).kcal : null;
    const strip = h('div', { class: 'week', role: 'group', 'aria-label': 'Choisir un jour' }, days.map(id => {
      const dt = new Date(id + 'T12:00'), j = S().journaux[id], kc = j && (j.items || []).length ? E.totaux(j.items).k : null;
      const fut = id > t;
      return h('button', { class: 'daybtn' + (id === jour ? ' on' : ''), type: 'button', disabled: fut, 'aria-pressed': String(id === jour), 'aria-label': longDate(id) + (kc === null ? ', rien de noté' : ', ' + kc + ' kcal'), onclick: () => { jour = id; U.refresh(); } },
        h('small', null, dt.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').slice(0, 3)),
        kc === null ? h('span', { class: 'ringw empty' }, h('b', null, String(dt.getDate()))) : h('span', { style: 'position:relative;display:grid;place-items:center' }, ring(cible ? kc / cible : 1, 34, 3, kc > (cible || 1e9) * 1.05 ? 'var(--bad)' : 'var(--body)'), h('b', { style: 'position:absolute' }, String(dt.getDate()))));
    }));
    return h('div', { style: 'display:flex;gap:6px;align-items:center' }, strip, h('button', { class: 'round press', type: 'button', style: 'background:var(--fill);flex:none', 'aria-label': 'Calendrier', onclick: () => calendrier() }, icon('today')));
  }
  // Le jour en un regard : ce qui reste, puis l'équilibre (protéines d'abord) ; calories et macros restent des repères.
  function resumeJour(d, b) {
    const reste = b.restant, t = b.totaux, m = b.macros, simple = !!(S().profil || {}).modeSimple;
    const pct = Math.max(0, Math.min(1, b.mange / b.total));
    const lines = ['Objectif du jour : ' + (b.perso ? 'personnalisé, ' : 'calculé, ') + fr(b.base) + ' kcal.',
      b.bonus ? 'Activité hors programme : +' + b.bonus + ' kcal (50 % de ' + b.horsProgKcal + ' kcal estimées, par prudence).' : 'Calories d’activité ajoutées : ' + (S().prefs.bonusActivite ? 'aucune activité hors programme notée.' : 'option désactivée (Profil › Nutrition).'),
      b.report ? 'Report de la veille : +' + b.report + ' kcal (200 maximum).' : 'Report de la veille : ' + (S().prefs.report ? 'rien à reporter.' : 'option désactivée.'),
      'Noté : ' + fr(b.mange) + ' kcal. Reste = ' + fr(b.total) + ' − ' + fr(b.mange) + ' = ' + fr(reste) + ' kcal.'].concat(b.perso ? [] : d.phys.calcul);
    const mac = (lbl, have, goal) => h('div', { class: 'jr-mac' }, h('span', null, lbl), h('b', { class: 'num' }, fr(have) + ' / ' + goal + ' g'), h('i', { class: 'jr-barre', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.min(100, have / goal * 100) + '%' })));
    const K = window.CapKit;
    const mac2 = (lbl, have, goal, coul) => h('div', { class: 'jr-m' }, h('div', { class: 'jr-m-h' }, h('span', null, lbl), h('b', { class: 'num' }, fr(have) + h2s(goal))), h('i', { class: 'jr-barre', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.min(100, have / goal * 100) + '%;background:' + coul })));
    function h2s(g) { return ' / ' + g + ' g'; }
    return h('section', { class: 'jr-resume v2', 'aria-label': 'Résumé du jour' },
      h('div', { class: 'jr-haut' },
        K ? K.anneau({ valeur: b.mange, max: b.total, label: 'Calories du jour', centre: U.nombre('kcal-reste-' + jour, Math.abs(reste), v => fr(v)), sousCentre: reste >= 0 ? 'kcal restantes' : 'kcal au-dessus de l’objectif', couleur: 'var(--corps)', taille: 132, epaisseur: 12, cls: 'jr-an' }) : null,
        h('div', { class: 'jr-macs2' }, mac2('Protéines', t.p, m.prot, 'var(--corps)'), simple ? h('p', { class: 'foot muted jr-simple' }, 'Mode simple : glucides et lipides masqués.') : [mac2('Glucides', t.c, m.glu, 'var(--ink-2)'), mac2('Lipides', t.f, m.lip, 'var(--faint)')])),
      h('p', { class: 'jr-detail' }, 'Objectif ' + fr(b.base) + (b.bonus ? ' · +' + b.bonus + ' activité' : '') + (b.report ? ' · +' + b.report + ' report' : '') + ' · noté ' + fr(b.mange)),
      extras(), U.howBtn('Calories du jour', lines));
  }
  // Fibres, sucres, sel : seulement pour les aliments dont la source les fournit (jamais estimés)
  function extras() {
    const its = (journal(jour).items || []), avec = its.filter(x => ['fib', 'sug', 'sel'].some(k => typeof x[k] === 'number'));
    if (!avec.length) return null;
    const som = k => Math.round(avec.reduce((s2, x) => s2 + (x[k] || 0), 0) * 10) / 10;
    return h('p', { class: 'jr-extra' }, 'Fibres ' + fr(som('fib'), 1) + ' g · Sucres ' + fr(som('sug'), 1) + ' g · Sel ' + fr(som('sel'), 1) + ' g', h('small', null, ' · sur ' + avec.length + ' aliment' + (avec.length > 1 ? 's' : '') + ' renseigné' + (avec.length > 1 ? 's' : '') + ' (' + its.length + ' notés)'));
  }
  function ligneEau(j) {
    const goal = E.objectifEau(poidsActuel());
    const setE = async v => { const jj = journal(jour); const avant = jj.eauMl; jj.eauMl = Math.max(0, v); try { await saveJournal(jour, jj); if (avant < goal && jj.eauMl >= goal && window.CapSon) window.CapSon.jouer('objectif'); } catch (e) { U.toast('Échec, réessaie'); } };
    return h('div', { class: 'jr-ligne' }, h('span', { class: 'jr-ic eau' }, icon('drop')), h('span', { class: 'td-l' }, h('b', null, U.nombre('eau-' + jour, j.eauMl, v => fr(v) + ' ml')), h('small', null, 'Eau · repère ' + fr(goal) + ' ml')),
      h('button', { class: 'round press jr-mini', type: 'button', 'aria-label': 'Retirer 250 ml', disabled: !j.eauMl, onclick: () => setE(j.eauMl - 250) }, icon('minus')),
      h('button', { class: 'round press jr-mini plein', type: 'button', 'aria-label': 'Ajouter 250 ml', onclick: () => setE(j.eauMl + 250) }, icon('plus')));
  }
  function ligneActivite(d, j) {
    const kc = j.activites.reduce((s2, a) => s2 + (a.kcal || 0), 0), min = j.activites.reduce((s2, a) => s2 + (a.min || 0), 0);
    return h('div', { class: 'jr-ligne' }, h('span', { class: 'jr-ic act' }, icon('run')), h('span', { class: 'td-l' }, h('b', null, j.activites.length ? U.nombre('act-' + jour, kc, v => fr(v) + ' kcal') : 'Aucune activité'), h('small', null, j.activites.length ? min + ' min · estimation' : 'Sport, marche, vélo…')),
      j.activites.length ? h('button', { class: 'btn small text', type: 'button', onclick: () => listeActivites(d) }, 'Voir') : null,
      h('button', { class: 'round press jr-mini plein', type: 'button', 'aria-label': 'Ajouter une activité', onclick: () => ajouterActivite(d) }, icon('plus')));
  }
  function carteCalories(d, b) {
    const reste = b.restant;
    const lines = [
      'Objectif du jour : ' + (b.perso ? 'personnalisé, ' : 'calculé, ') + fr(b.base) + ' kcal.',
      b.bonus ? 'Activité hors programme : +' + b.bonus + ' kcal (50 % de ' + b.horsProgKcal + ' kcal estimées, par prudence).' : 'Calories d’activité ajoutées : ' + (S().prefs.bonusActivite ? 'aucune activité hors programme notée.' : 'option désactivée (Réglages).'),
      b.report ? 'Report de la veille : +' + b.report + ' kcal (200 maximum).' : 'Report de la veille : ' + (S().prefs.report ? 'rien à reporter.' : 'option désactivée.'),
      'Noté aujourd’hui : ' + fr(b.mange) + ' kcal. Reste = ' + fr(b.total) + ' − ' + fr(b.mange) + ' = ' + fr(reste) + ' kcal.'
    ].concat(b.perso ? [] : d.phys.calcul);
    return h('section', { class: 'panel' },
      h('div', { class: 'hero' }, h('div', null, h('b', null, U.nombre('kcal-reste-' + jour, Math.abs(reste), v => fr(v))), h('div', { class: 'muted sub' }, reste >= 0 ? 'kcal restantes' : 'kcal au-dessus de l’objectif')), h('span', { style: 'position:relative;display:grid;place-items:center' }, ring(b.mange / b.total, 96, 10, reste < 0 ? 'var(--bad)' : 'var(--ink)', Math.round(b.mange / b.total * 100) + ' % de l’objectif', 'kcal-' + jour), h('span', { style: 'position:absolute;color:var(--body)' }, icon('flame')))),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px' }, h('span', { class: 'chip neutral' }, 'Objectif ' + fr(b.base)), b.bonus ? h('span', { class: 'chip info' }, '+' + b.bonus + ' activité') : null, b.report ? h('span', { class: 'chip info' }, '+' + b.report + ' report') : null, h('span', { class: 'chip neutral' }, 'Noté ' + fr(b.mange))),
      U.howBtn('Calories du jour', lines));
  }
  function cartesMacros(d, b) {
    const t = b.totaux, m = b.macros, simple = !!(S().profil || {}).modeSimple;
    const card = (lbl, have, goal, col) => {
      const rest = Math.round(goal - have);
      return h('div', { class: 'stat', style: 'gap:8px' }, h('span', { style: 'position:relative;display:grid;place-items:center;align-self:flex-start' }, ring(have / goal, 44, 5, col, Math.round(have) + ' g sur ' + goal + ' g', lbl + jour)), h('b', null, U.nombre('mac-' + lbl + jour, Math.abs(rest), v => Math.round(v) + ' g')), h('span', null, lbl + (rest >= 0 ? ' restants' : ' en trop')));
    };
    if (simple) return h('div', { class: 'grid2' }, card('Protéines', t.p, m.prot, 'var(--body)'), h('div', { class: 'stat' }, h('b', null, 'Mode simple'), h('span', null, 'Glucides et lipides masqués. Réglages › Nutrition pour les afficher.')));
    return h('div', { class: 'stats' }, card('Protéines', t.p, m.prot, 'var(--body)'), card('Glucides', t.c, m.glu, '#FF9F0A'), card('Lipides', t.f, m.lip, 'var(--steel)'));
  }
  function carteEau(j) {
    const goal = E.objectifEau(poidsActuel());
    const setE = async v => { const jj = journal(jour); const avant = jj.eauMl; jj.eauMl = Math.max(0, v); try { await saveJournal(jour, jj); if (avant < goal && jj.eauMl >= goal && window.CapSon) window.CapSon.jouer('objectif'); } catch (e) { U.toast('Échec, réessaie'); } };
    return h('div', { class: 'stat', style: 'gap:8px' },
      h('div', { style: 'display:flex;align-items:center;gap:6px;color:var(--steel)' }, icon('drop'), h('span', { class: 'foot', style: 'color:var(--muted)' }, 'Eau')),
      h('b', null, U.nombre('eau-' + jour, j.eauMl, v => fr(v) + ' ml')), h('span', null, 'sur ' + fr(goal) + ' ml'),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.min(100, j.eauMl / goal * 100) + '%;background:var(--steel)' })),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'round press', type: 'button', style: 'width:36px;height:36px;background:var(--fill)', 'aria-label': 'Retirer 250 ml', disabled: !j.eauMl, onclick: () => setE(j.eauMl - 250) }, icon('minus')), h('button', { class: 'round press', type: 'button', style: 'width:36px;height:36px;background:var(--accent-soft);color:var(--accent);flex:1;border-radius:999px', 'aria-label': 'Ajouter 250 ml', onclick: () => setE(j.eauMl + 250) }, icon('plus'), h('span', { class: 'foot', style: 'font-weight:600;margin-left:2px' }, '250 ml'))));
  }
  function carteActivite(d, j) {
    const kc = j.activites.reduce((s, a) => s + (a.kcal || 0), 0), min = j.activites.reduce((s, a) => s + (a.min || 0), 0);
    return h('div', { class: 'stat', style: 'gap:8px' },
      h('div', { style: 'display:flex;align-items:center;gap:6px;color:var(--body)' }, icon('run'), h('span', { class: 'foot', style: 'color:var(--muted)' }, 'Activité')),
      h('b', null, U.nombre('act-' + jour, kc, v => fr(v) + ' kcal')), h('span', null, min ? min + ' min, estimation' : 'Rien de noté'),
      h('div', { style: 'flex:1' }),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' }, j.activites.length ? h('button', { class: 'btn small secondary', type: 'button', style: 'flex:1 1 60px;min-width:0;min-height:36px;padding:0 10px', onclick: () => listeActivites(d) }, 'Voir') : null, h('button', { class: 'btn small tinted', type: 'button', style: 'flex:1 1 80px;min-width:0;min-height:36px;padding:0 10px', onclick: () => ajouterActivite(d) }, icon('plus'), 'Ajouter')));
  }
  function listeRepas(d, j) {
    const blocs = E.ORDRE_CRENEAUX.map(sl => {
      const items = j.items.filter(it => it.slot === sl);
      const kc = E.totaux(items).k;
      return h('div', { class: 'panel flush' },
        h('div', { class: 'cell slot-h' }, h('span', { class: 'lbl', style: 'font-weight:600' }, E.CRENEAUX[sl], h('small', null, items.length ? fr(kc) + ' kcal' : 'Rien de noté')), h('button', { class: 'round press', type: 'button', style: 'width:34px;height:34px;background:var(--fill)', 'aria-label': 'Ajouter au ' + E.CRENEAUX[sl].toLowerCase(), onclick: () => ajouterAliment(sl) }, icon('plus'))),
        items.map(it => h('button', { class: 'cell', type: 'button', onclick: () => modifierEntree(it) },
          h('span', { class: 'lbl' }, it.n, h('small', null, (it.q ? (it.unit === 'portion' ? fr(it.q, 1) + ' portion' + (it.q > 1 ? 's' : '') : fr(it.q) + ' g') + ' · ' : '') + 'P ' + fr(it.p) + ' · G ' + fr(it.c) + ' · L ' + fr(it.f) + (it.src === 'scan' ? ' · estimé par photo' : ''))),
          h('span', { class: 'val num', style: 'color:var(--ink);font-weight:600' }, fr(it.k)), icon('chev', 'chev'))));
    });
    return U.section('Repas', j.items.length ? null : 'Rien de noté pour ce jour. Cap n’estime rien à ta place.', blocs);
  }
  // ================================================================ Menu d'ajout (bouton flottant)
  J.menuAjout = d => {
    let close;
    const go = fn => () => { close(); setTimeout(fn, 60); };
    const photo = AI.photoDispo();
    let ti = 0;
    const tile = (ic, t, s, fn, dis) => h('button', { class: 'tile press', type: 'button', disabled: !!dis, onclick: fn, style: 'animation-delay:' + (ti++ * 35) + 'ms' }, h('span', { class: 'tile-i' }, icon(ic)), h('b', null, t), s ? h('small', null, s) : null);
    close = U.sheet('Ajouter', [h('div', { class: 'tiles' },
      tile('camera', 'Scanner', 'Photo, code-barres, étiquette', go(() => J.ecranScan(d))),
      tile('search', 'Rechercher', 'Base d’aliments, favoris', go(() => ajouterAliment())),
      tile('edit', 'Ajout rapide', 'Calories et macros', go(() => ajoutRapide())),
      tile('drop', 'Eau', '+250 ml', go(async () => { const j = journal(jour); j.eauMl += 250; try { await saveJournal(jour, j); U.toast('+250 ml'); } catch (e) { U.toast('Échec, réessaie'); } })),
      tile('run', 'Activité', 'Sport, marche', go(() => ajouterActivite(d))),
      tile('scale', 'Pesée', 'Poids, tour de taille', go(() => U.addPesee()))),
      !photo ? h('p', { class: 'foot muted' }, 'L’analyse photo utilise Claude. Elle fonctionne quand Cap est ouvert dans l’appli Claude, connecté, et que tu l’autorises.') : null], { focus: false });
  };

  // ================================================================ Recherche d'aliments
  function ajouterAliment(slot, pick) {
    const q = h('input', { id: 'q-food', type: 'search', placeholder: 'Rechercher un aliment', autocomplete: 'off', 'aria-label': 'Rechercher un aliment' });
    const list = h('div', { style: 'display:flex;flex-direction:column;gap:12px' });
    let close;
    const row = al => h('button', { class: 'cell', type: 'button', onclick: () => { close(); detailAliment(al, { slot, pick }); } },
      h('span', { class: 'lbl' }, al.n, h('small', null, al.src === 'recette' ? fr(al.k) + ' kcal par portion' : fr(al.k * al.portion / 100) + ' kcal · ' + al.portionLabel + ' (' + al.portion + ' g)')), estFavori(al) ? h('span', { style: 'color:#FF9F0A' }, icon('star')) : null, icon('chev', 'chev'));
    const grp = (titre, arr) => arr.length ? h('div', { class: 'sec' }, h('div', { class: 'cap' }, titre), h('div', { class: 'panel flush' }, arr.map(row))) : null;
    function draw() {
      list.textContent = '';
      const all = tousAliments(), rg = regime();
      if (q.value.trim()) {
        const r = F.chercher(q.value, all, rg).slice(0, 40);
        U.add(list, r.length ? h('div', { class: 'panel flush' }, r.map(row)) : h('p', { class: 'muted sub' }, 'Aucun résultat. Crée cet aliment ou utilise l’ajout rapide.'));
        return;
      }
      const fav = all.filter(estFavori).filter(a => F.compatible(a, rg));
      const recents = [], vus = {};
      Object.keys(S().journaux).sort().reverse().slice(0, 30).forEach(k => (S().journaux[k].items || []).slice().reverse().forEach(it => { const e = E.normEntree(it); if (!vus[e.n] && recents.length < 8) { vus[e.n] = 1; recents.push(e); } }));
      if (!pick && recents.length) U.add(list, h('div', { class: 'sec' }, h('div', { class: 'cap' }, 'Récents'), h('div', { class: 'panel flush' }, recents.map(e => h('button', { class: 'cell', type: 'button', onclick: async () => { close(); await ajouterEntree(jour, slot || E.creneauParHeure(new Date()), Object.assign({}, e, { id: null, slot: null, ts: null })); } }, h('span', { class: 'lbl' }, e.n, h('small', null, (e.q ? fr(e.q) + (e.unit === 'portion' ? ' portion · ' : ' g · ') : '') + fr(e.k) + ' kcal')), icon('plus'))))));
      U.add(list, grp('Favoris', fav), grp('Mes recettes', all.filter(a => a.src === 'recette')), grp('Mes aliments', all.filter(a => a.src === 'perso')), grp('Tous les aliments', F.chercher('', F.BASE, rg)));
    }
    q.addEventListener('input', draw);
    const btns = pick ? null : h('div', { class: 'row-btns' }, h('button', { class: 'btn small secondary', type: 'button', onclick: () => { close(); ajoutRapide(slot); } }, 'Ajout rapide'), h('button', { class: 'btn small secondary', type: 'button', onclick: () => { close(); creerAliment(); } }, 'Créer un aliment'), h('button', { class: 'btn small secondary', type: 'button', onclick: () => { close(); codeBarres(slot); } }, 'Code-barres'), h('button', { class: 'btn small secondary', type: 'button', onclick: () => { close(); creerRecette(); } }, 'Recette'));
    close = U.sheet(pick ? 'Choisir un aliment' : 'Ajouter' + (slot ? ' · ' + E.CRENEAUX[slot] : ''), [h('div', { class: 'searchbox' }, icon('search'), q), btns, list, h('p', { class: 'foot muted' }, 'Valeurs moyennes des tables publiques (Ciqual, USDA), à ±10-15 %. « est. » = plat estimé.')], { focus: false });
    draw();
  }
  // ---------- Code-barres : Open Food Facts (base collaborative, licence ODbL) ----------
  // Seul le numéro est envoyé. Les valeurs sont celles des contributeurs : à vérifier sur l'étiquette.
  function lireOFF(code, data) {
    if (!data || data.status !== 1 || !data.product) return { erreur: 'introuvable' };
    const pr = data.product, n = pr.nutriments || {};
    const v = k => { const x = typeof n[k] === 'string' && n[k] !== '' ? +n[k] : n[k]; return typeof x === 'number' && isFinite(x) && x >= 0 ? x : null; };
    const k = v('energy-kcal_100g') !== null ? v('energy-kcal_100g') : (v('energy_100g') !== null ? Math.round(v('energy_100g') / 4.184) : null);
    if (k === null || k > 900 || v('proteins_100g') === null || v('carbohydrates_100g') === null || v('fat_100g') === null) return { erreur: 'incomplet', nom: pr.product_name || null };
    const sq = typeof pr.serving_quantity === 'number' && pr.serving_quantity > 0 && pr.serving_quantity <= 1000 ? Math.round(pr.serving_quantity) : null;
    const al = { id: 'off:' + code, code, n: (pr.product_name || 'Produit ' + code).slice(0, 60) + (pr.brands ? ' (' + String(pr.brands).split(',')[0].trim().slice(0, 30) + ')' : ''), cat: 'Code-barres', k: Math.round(k), p: Math.round(v('proteins_100g') * 10) / 10, c: Math.round(v('carbohydrates_100g') * 10) / 10, f: Math.round(v('fat_100g') * 10) / 10, portion: sq || 100, portionLabel: sq ? '1 portion' : '100 g', tags: [], src: 'off' };
    [['fiber_100g', 'fib'], ['sugars_100g', 'sug'], ['salt_100g', 'sel']].forEach(([a, b]) => { if (v(a) !== null) al[b] = Math.round(v(a) * 10) / 10; });
    return { al };
  }
  // Code-barres : écran scan en direct (caméra, ou numéro tapé)
  function codeBarres(slot) { return J.ecranScan(U.derive(), 'code', slot); }
  J.lireOFF = lireOFF;
  const CUISABLE = ['Viandes', 'Poissons', 'Œufs', 'Légumes', 'Féculents', 'Végétal', 'Légumineuses', 'Mes aliments'];
  function detailAliment(al, o) {
    o = o || {};
    const rec = al.src === 'recette';
    const st = { q: rec ? 1 : al.portion, cuisson: 'aucune', slot: o.slot || E.creneauParHeure(new Date()) };
    const calc = () => { const e = rec ? { n: al.n, q: st.q, unit: 'portion', k: Math.round(al.k * st.q), p: Math.round(al.p * st.q * 10) / 10, c: Math.round(al.c * st.q * 10) / 10, f: Math.round(al.f * st.q * 10) / 10 } : E.entreeDepuisAliment(al, st.q, st.cuisson);
      if (!rec) ['fib', 'sug', 'sel'].forEach(k => { if (typeof al[k] === 'number') e[k] = Math.round(al[k] * st.q / 100 * 100) / 100; });
      if (al.src === 'off') e.code = al.code;
      return e; };
    const res = h('div', { class: 'panel' });
    const err = h('div', { class: 'err', role: 'alert' });
    let addBtn;
    const draw = () => {
      res.textContent = '';
      const valid = st.q > 0 && st.q <= (rec ? 20 : 3000);
      err.textContent = valid ? '' : (rec ? 'Entre 0,1 et 20 portions.' : 'Entre 1 et 3 000 g.');
      if (addBtn) addBtn.disabled = !valid;
      if (!valid) return;
      const e = calc();
      U.add(res, h('div', { class: 'hero' }, h('div', null, h('b', { class: 'num' }, fr(e.k)), h('span', null, ' kcal'))), h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', null, fr(e.p, 1) + ' g'), h('span', null, 'Protéines')), h('div', { class: 'stat' }, h('b', null, fr(e.c, 1) + ' g'), h('span', null, 'Glucides')), h('div', { class: 'stat' }, h('b', null, fr(e.f, 1) + ' g'), h('span', null, 'Lipides'))),
        st.cuisson !== 'aucune' ? h('p', { class: 'foot muted' }, 'Cuisson : +' + fr(E.CUISSON[st.cuisson][1] * st.q / 100, 1) + ' g de matière grasse estimés (' + E.CUISSON[st.cuisson][1] + ' g pour 100 g, hypothèse).') : null);
    };
    const qIn = numInput('q-qte', st.q, rec ? '1' : '100', v => { st.q = v; draw(); });
    const chips = (rec ? [[0.5, '½ portion'], [1, '1 portion'], [2, '2 portions']] : [[al.portion, al.portionLabel + ' (' + al.portion + ' g)'], [Math.round(al.portion / 2), '½'], [al.portion * 2, '×2'], [100, '100 g']])
      .map(([v, t]) => h('button', { class: 'chip neutral press', type: 'button', onclick: () => { st.q = v; qIn.value = String(v).replace('.', ','); draw(); } }, t));
    const fav = h('button', { class: 'round press', type: 'button', style: 'background:var(--fill);color:' + (estFavori(al) ? '#FF9F0A' : 'var(--ink-2)'), 'aria-label': estFavori(al) ? 'Retirer des favoris' : 'Ajouter aux favoris', 'aria-pressed': String(estFavori(al)), onclick: async e => { const b = e.currentTarget; try { await basculerFavori(al); const on = estFavori(al); b.style.color = on ? '#FF9F0A' : 'var(--ink-2)'; b.setAttribute('aria-pressed', String(on)); U.toast(on ? 'Ajouté aux favoris' : 'Retiré des favoris'); } catch (x) { U.toast('Échec, réessaie'); } } }, icon('star'));
    let close;
    addBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const e = calc(); e.src = al.src; e.ref = cle(al);
      if (o.pick) { close(); o.pick(e, al, st.q, st.cuisson); return; }
      close(); await ajouterEntree(o.date || jour, st.slot, e);
    } }, o.pick ? 'Ajouter' : 'Ajouter au journal');
    close = U.sheet(al.n, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' }, h('p', { class: 'muted sub' }, rec ? 'Par portion : ' + fr(al.k) + ' kcal' : 'Pour 100 g : ' + fr(al.k) + ' kcal · P ' + fr(al.p, 1) + ' · G ' + fr(al.c, 1) + ' · L ' + fr(al.f, 1)), fav),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px' }, chips),
      h('label', { class: 'field', for: 'q-qte' }, rec ? 'Nombre de portions' : 'Quantité (g)', qIn), err,
      !rec && (CUISABLE.indexOf(al.cat) >= 0) ? h('div', { class: 'field' }, 'Cuisson', seg(Object.keys(E.CUISSON).map(k => [k, E.CUISSON[k][0]]), st.cuisson, v => { st.cuisson = v; draw(); }, 'Cuisson')) : null,
      o.pick ? null : h('div', { class: 'field' }, 'Repas', slotSeg(st.slot, v => { st.slot = v; })),
      res, addBtn], { focus: false });
    draw();
  }
  async function ajouterEntree(date, slot, e) {
    const j = journal(date);
    const it = Object.assign({}, e, { id: U.uid(), slot, ts: new Date().toISOString() });
    j.items.push(it);
    try { await saveJournal(date, j); U.toast('Ajouté · ' + fr(it.k) + ' kcal'); } catch (x) { U.toast('Échec, réessaie'); }
  }
  function modifierEntree(it) {
    const st = { q: it.q || 1, slot: it.slot, dup: today() };
    const base = Object.assign({}, it);
    const hasQ = !!it.q;
    const res = h('p', { class: 'sub' });
    const scaled = () => { const f = hasQ ? st.q / it.q : st.q; const o = { k: Math.round(base.k * f), p: Math.round(base.p * f * 10) / 10, c: Math.round(base.c * f * 10) / 10, f: Math.round(base.f * f * 10) / 10 }; ['fib', 'sug', 'sel'].forEach(k => { if (typeof base[k] === 'number') o[k] = Math.round(base[k] * f * 100) / 100; }); return o; };
    const err = h('div', { class: 'err', role: 'alert' });
    let save;
    const draw = () => { const ok = st.q > 0 && st.q <= (hasQ ? 3000 : 20); err.textContent = ok ? '' : 'Quantité invalide.'; if (save) save.disabled = !ok; if (!ok) return; const v = scaled(); res.textContent = fr(v.k) + ' kcal · P ' + fr(v.p, 1) + ' g · G ' + fr(v.c, 1) + ' g · L ' + fr(v.f, 1) + ' g'; };
    const qIn = numInput('e-qte', st.q, '', v => { st.q = v; draw(); });
    const dIn = h('input', { id: 'e-dup', type: 'date', value: today(), max: today() });
    let close;
    save = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const j = journal(jour); const i = j.items.findIndex(x => x.id === it.id); if (i < 0) { close(); return; }
      j.items[i] = Object.assign({}, j.items[i], scaled(), { q: hasQ ? st.q : (it.q || null), slot: st.slot });
      if (!hasQ && st.q !== 1) j.items[i].n = it.n + ' ×' + fr(st.q, 1);
      try { await saveJournal(jour, j); close(); U.toast('Modifié'); } catch (e) { err.textContent = 'Échec, réessaie.'; }
    } }, 'Enregistrer');
    const dup = h('button', { class: 'btn secondary', type: 'button', onclick: async () => { const v = scaled(); close(); await ajouterEntree(dIn.value || today(), st.slot, Object.assign({}, it, v, { q: hasQ ? st.q : it.q, id: null })); } }, icon('copy'), 'Dupliquer');
    const del = h('button', { class: 'btn text', type: 'button', style: 'color:var(--bad)', onclick: async () => { const j = journal(jour); j.items = j.items.filter(x => x.id !== it.id); try { await saveJournal(jour, j); close(); U.toast('Supprimé'); } catch (e) { U.toast('Échec, réessaie'); } } }, icon('trash'), 'Supprimer');
    close = U.sheet(it.n, [
      it.src === 'scan' ? h('p', { class: 'foot muted' }, 'Estimé à partir d’une photo' + (it.conf ? ' (confiance ' + it.conf + ')' : '') + '.') : null,
      h('label', { class: 'field', for: 'e-qte' }, hasQ ? (it.unit === 'portion' ? 'Portions' : 'Quantité (g)') : 'Multiplier par', qIn), err, res,
      h('div', { class: 'field' }, 'Repas', slotSeg(st.slot, v => { st.slot = v; })), save,
      h('div', { class: 'panel', style: 'gap:8px' }, h('label', { class: 'field', for: 'e-dup' }, 'Dupliquer vers le', dIn), dup), del], { focus: false });
    draw();
  }
  function ajoutRapide(slot) {
    const st = { n: '', k: null, p: 0, c: 0, f: 0, slot: slot || E.creneauParHeure(new Date()) };
    const nIn = h('input', { id: 'r-n', placeholder: 'Ex. sandwich maison', autocomplete: 'off' }); nIn.addEventListener('input', () => { st.n = nIn.value; });
    const err = h('div', { class: 'err', role: 'alert' });
    let close;
    close = U.sheet('Ajout rapide', [h('label', { class: 'field', for: 'r-n' }, 'Nom', nIn), h('div', { class: 'grid2' },
      h('label', { class: 'field', for: 'r-k' }, 'Calories (kcal)', numInput('r-k', null, '450', v => { st.k = v; }, 'numeric')), h('label', { class: 'field', for: 'r-p' }, 'Protéines (g)', numInput('r-p', null, '0', v => { st.p = v || 0; })),
      h('label', { class: 'field', for: 'r-c' }, 'Glucides (g)', numInput('r-c', null, '0', v => { st.c = v || 0; })), h('label', { class: 'field', for: 'r-f' }, 'Lipides (g)', numInput('r-f', null, '0', v => { st.f = v || 0; }))),
      h('div', { class: 'field' }, 'Repas', slotSeg(st.slot, v => { st.slot = v; })), err,
      h('button', { class: 'btn', type: 'button', onclick: async () => { if (!st.n.trim()) { err.textContent = 'Donne un nom.'; return; } if (!(st.k > 0 && st.k <= 5000)) { err.textContent = 'Calories entre 1 et 5 000.'; return; } close(); await ajouterEntree(jour, st.slot, { n: st.n.trim().slice(0, 60), k: Math.round(st.k), p: st.p, c: st.c, f: st.f, src: 'manuel' }); } }, 'Ajouter au journal')]);
  }
  function creerAliment(existant) {
    const st = Object.assign({ n: '', k: null, p: null, c: null, f: null, portion: 100, portionLabel: '1 portion' }, existant || {});
    const err = h('div', { class: 'err', role: 'alert' }), warn = h('p', { class: 'foot', style: 'color:var(--warn)' });
    const nIn = h('input', { id: 'c-n', value: st.n, placeholder: 'Ex. Barre protéinée X' }); nIn.addEventListener('input', () => { st.n = nIn.value; check(); });
    const lIn = h('input', { id: 'c-l', value: st.portionLabel }); lIn.addEventListener('input', () => { st.portionLabel = lIn.value; });
    const check = () => {
      warn.textContent = '';
      if (st.k > 0 && st.p >= 0 && st.c >= 0 && st.f >= 0) { const km = st.p * 4 + st.c * 4 + st.f * 9; if (Math.abs(km - st.k) / st.k > 0.25) warn.textContent = 'Les macros donnent ' + Math.round(km) + ' kcal pour 100 g, contre ' + st.k + ' saisies. Vérifie l’étiquette.'; }
    };
    let close;
    close = U.sheet(existant ? 'Modifier l’aliment' : 'Créer un aliment', [h('p', { class: 'muted sub' }, 'Recopie l’étiquette nutritionnelle (valeurs pour 100 g).'),
      h('label', { class: 'field', for: 'c-n' }, 'Nom', nIn),
      h('div', { class: 'grid2' }, h('label', { class: 'field', for: 'c-k' }, 'kcal / 100 g', numInput('c-k', st.k, '', v => { st.k = v; check(); }, 'numeric')), h('label', { class: 'field', for: 'c-p' }, 'Protéines / 100 g', numInput('c-p', st.p, '', v => { st.p = v; check(); })),
        h('label', { class: 'field', for: 'c-c' }, 'Glucides / 100 g', numInput('c-c', st.c, '', v => { st.c = v; check(); })), h('label', { class: 'field', for: 'c-f' }, 'Lipides / 100 g', numInput('c-f', st.f, '', v => { st.f = v; check(); })),
        h('label', { class: 'field', for: 'c-g' }, 'Portion (g)', numInput('c-g', st.portion, '100', v => { st.portion = v; }, 'numeric')), h('label', { class: 'field', for: 'c-l' }, 'Nom de la portion', lIn)),
      err, warn,
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!st.n.trim()) { err.textContent = 'Donne un nom.'; return; }
        if (!(st.k >= 0 && st.k <= 900)) { err.textContent = 'Calories pour 100 g entre 0 et 900.'; return; }
        if ([st.p, st.c, st.f].some(v => !(v >= 0)) || st.p + st.c + st.f > 100) { err.textContent = 'Protéines + glucides + lipides : entre 0 et 100 g pour 100 g.'; return; }
        if (!(st.portion > 0 && st.portion <= 3000)) { err.textContent = 'Portion entre 1 et 3 000 g.'; return; }
        const id = existant ? existant.id : U.uid();
        try { await U.put('aliments', id, { n: st.n.trim().slice(0, 60), k: st.k, p: st.p, c: st.c, f: st.f, portion: Math.round(st.portion), portionLabel: (st.portionLabel || '1 portion').slice(0, 30) }); close(); U.toast('Aliment enregistré'); } catch (e) { err.textContent = 'Échec, réessaie.'; }
      } }, 'Enregistrer')], { focus: false });
  }
  function creerRecette(existant) {
    const st = { n: existant ? existant.n : '', portions: existant ? existant.portions : 1, ing: existant ? (existant.ingredients || []).slice() : [] };
    const list = h('div'), tot = h('div', { class: 'note' }), err = h('div', { class: 'err', role: 'alert' });
    const nIn = h('input', { id: 'rc-n', value: st.n, placeholder: 'Ex. Bowl poulet riz' }); nIn.addEventListener('input', () => { st.n = nIn.value; });
    const draw = () => {
      list.textContent = '';
      U.add(list, st.ing.length ? h('div', { class: 'panel flush' }, st.ing.map((e, i) => h('div', { class: 'cell' }, h('span', { class: 'lbl' }, e.n, h('small', null, (e.q ? fr(e.q) + (e.unit === 'portion' ? ' portion · ' : ' g · ') : '') + fr(e.k) + ' kcal')), h('button', { class: 'round press', type: 'button', style: 'width:32px;height:32px;background:var(--fill)', 'aria-label': 'Retirer ' + e.n, onclick: () => { st.ing.splice(i, 1); draw(); } }, icon('trash'))))) : h('p', { class: 'muted sub' }, 'Aucun ingrédient.'));
      const t = E.totaux(st.ing), n = st.portions > 0 ? st.portions : 1;
      tot.textContent = 'Recette entière : ' + fr(t.k) + ' kcal. Par portion (÷ ' + fr(n, 1) + ') : ' + fr(t.k / n) + ' kcal · P ' + fr(t.p / n, 1) + ' · G ' + fr(t.c / n, 1) + ' · L ' + fr(t.f / n, 1);
    };
    let close;
    close = U.sheet(existant ? 'Modifier la recette' : 'Créer une recette', [h('label', { class: 'field', for: 'rc-n' }, 'Nom', nIn),
      h('label', { class: 'field', for: 'rc-p' }, 'Nombre de portions', numInput('rc-p', st.portions, '1', v => { st.portions = v; draw(); })),
      h('div', { class: 'cap', style: 'margin:0' }, 'Ingrédients'), list,
      h('button', { class: 'btn tinted small', type: 'button', onclick: () => ajouterAliment(null, e => { st.ing.push(e); draw(); }) }, icon('plus'), 'Ajouter un ingrédient'),
      tot, err,
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!st.n.trim()) { err.textContent = 'Donne un nom.'; return; }
        if (!st.ing.length) { err.textContent = 'Ajoute au moins un ingrédient.'; return; }
        if (!(st.portions > 0 && st.portions <= 50)) { err.textContent = 'Entre 1 et 50 portions.'; return; }
        const t = E.totaux(st.ing), n = st.portions;
        const id = existant ? existant.id : U.uid();
        try { await U.put('recettes', id, { n: st.n.trim().slice(0, 60), portions: n, ingredients: st.ing.map(e => ({ n: e.n, q: e.q || null, unit: e.unit || null, k: e.k, p: e.p, c: e.c, f: e.f })), k: Math.round(t.k / n), p: Math.round(t.p / n * 10) / 10, c: Math.round(t.c / n * 10) / 10, f: Math.round(t.f / n * 10) / 10 }); close(); U.toast('Recette enregistrée'); } catch (e) { err.textContent = 'Échec, réessaie.'; }
      } }, 'Enregistrer la recette')], { focus: false });
    draw();
  }

  // ================================================================ Écran scan (Photo, Code-barres, Étiquette)
  // Photo : analyse IA (CapAI). Code-barres : Open Food Facts. Étiquette : valeurs pour 100 g recopiées.
  // Le panneau résultat monte du bas ; les quantités +/− recalculent tout ; « Modifier » remplace l'estimation.
  async function produitOFF(code, signal) {
    const err = (c, nom) => Object.assign(new Error(c), { code: c, nom });
    if (navigator.onLine === false) throw err('horsligne');
    let r;
    try { r = await fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '?fields=product_name,product_name_fr,brands,nutriments,serving_quantity,nutriscore_grade,nova_group,additives_tags,labels_tags', { signal, headers: { Accept: 'application/json' } }); }
    catch (e) { if (e && e.name === 'AbortError') throw e; throw err(window.claude ? 'claude' : 'off'); }
    if (r.status === 429) throw err('trop');
    if (r.status === 404) throw err('introuvable');
    if (!r.ok) throw err('off');
    const data = await r.json();
    if (data && data.product && data.product.product_name_fr) data.product.product_name = data.product.product_name_fr;
    const x = lireOFF(code, data); // même lecture que la recherche par numéro (fibres, sucres, sel, portion)
    if (x.erreur) throw err(x.erreur, x.nom);
    const al = x.al;
    return { nom: al.n, par100: al, grammes: al.portion > 0 && al.portion <= 1000 ? al.portion : 100, cuisson: 'aucune', confiance: 'haute', code, qualite: qualite(data.product) };
  }
  // Note qualité Cap sur 100, calculée avec Open Food Facts (même principe public que les applis de notation) :
  // 60 points pour la qualité nutritionnelle (Nutri-Score), 30 pour les additifs, 10 pour le bio.
  const NOM_ADDITIF = { e100: 'curcumine', e120: 'carmin', e150d: 'caramel au sulfite d’ammonium', e160a: 'bêta-carotène', e170: 'carbonate de calcium', e202: 'sorbate de potassium', e211: 'benzoate de sodium', e250: 'nitrite de sodium', e252: 'nitrate de potassium', e260: 'acide acétique', e270: 'acide lactique', e300: 'acide ascorbique', e322: 'lécithines', e330: 'acide citrique', e331: 'citrates de sodium', e338: 'acide phosphorique', e407: 'carraghénanes', e410: 'farine de caroube', e412: 'gomme de guar', e415: 'gomme xanthane', e422: 'glycérol', e440: 'pectines', e450: 'diphosphates', e471: 'mono- et diglycérides', e500: 'carbonates de sodium', e621: 'glutamate monosodique', e950: 'acésulfame K', e951: 'aspartame', e955: 'sucralose', e960: 'glycosides de stéviol' };
  const POINTS_NUTRI = { a: 60, b: 45, c: 30, d: 15, e: 0 };
  const NOVA = { 1: 'Brut ou peu transformé', 2: 'Ingrédient culinaire', 3: 'Transformé', 4: 'Ultra-transformé' };
  function qualite(p) {
    const g = String(p.nutriscore_grade || '').toLowerCase();
    const additifs = (p.additives_tags || []).map(t => String(t).replace(/^[a-z]{2}:/, '').toLowerCase()).filter((t, i, a) => /^e\d/.test(t) && a.indexOf(t) === i)
      .map(t => ({ code: t.toUpperCase(), nom: NOM_ADDITIF[t] || NOM_ADDITIF[t.replace(/[a-z]+$/, '')] || null }));
    const bio = (p.labels_tags || []).some(t => /(^|:)(organic|bio|eu-organic|ab-agriculture-biologique)$/.test(String(t)));
    const nova = [1, 2, 3, 4].indexOf(Number(p.nova_group)) >= 0 ? Number(p.nova_group) : null;
    if (!(g in POINTS_NUTRI)) return { score: null, nutri: null, nova, additifs, bio };
    const score = POINTS_NUTRI[g] + Math.max(0, 30 - additifs.length * 8) + (bio ? 10 : 0);
    return { score, nutri: g.toUpperCase(), nova, additifs, bio };
  }
  const avisQualite = sc => (sc >= 75 ? ['Excellent', '#2FB45A'] : sc >= 50 ? ['Bon', '#8CC63F'] : sc >= 25 ? ['Médiocre', '#F59E0B'] : ['Mauvais', '#EF4444']);
  function carteQualite(q) {
    const lignes = [
      ['Nutri-Score', q.nutri || 'Inconnu'],
      [q.nova ? 'Transformation · NOVA ' + q.nova : 'Transformation', q.nova ? NOVA[q.nova] : 'Inconnue'],
      ['Additifs', q.additifs.length ? String(q.additifs.length) : 'Aucun'],
      ['Bio', q.bio ? 'Oui' : 'Non']
    ];
    const tete = q.score === null
      ? h('div', { class: 'sc-q-h' }, h('div', null, h('b', { class: 'sc-q-n' }, '–'), h('small', null, 'Pas assez d’informations pour noter ce produit')))
      : (() => { const [avis, coul] = avisQualite(q.score); return h('div', { class: 'sc-q-h' },
          h('div', null, h('b', { class: 'sc-q-n' }, String(q.score), h('small', null, '/100')), h('span', { class: 'sc-q-avis' }, h('i', { style: 'background:' + coul }), avis)),
          h('div', { class: 'sc-q-bar' }, h('i', { style: 'width:' + q.score + '%' }))); })();
    return h('div', { class: 'sc-qualite' }, tete,
      h('div', { class: 'sc-q-l' }, lignes.map(([a, b]) => h('div', null, h('span', null, a), h('b', null, b)))),
      q.additifs.length ? h('p', { class: 'sc-q-add' }, q.additifs.map(a => a.code + (a.nom ? ' ' + a.nom : '')).join(' · ')) : null,
      h('p', { class: 'sc-q-src' }, 'Note Cap calculée avec Open Food Facts : 60 % Nutri-Score, 30 % additifs, 10 % bio.'));
  }
  const MSG_OFF = {
    introuvable: 'Produit introuvable dans Open Food Facts. Essaie l’onglet Étiquette.',
    incomplet: 'Valeurs nutritionnelles incomplètes dans Open Food Facts. Essaie l’onglet Étiquette.',
    trop: 'Trop de recherches d’un coup. Réessaie dans une minute.',
    horsligne: 'Pas de connexion : la recherche de produit a besoin d’internet.',
    claude: 'La recherche de produit n’est pas disponible dans l’appli Claude. Ouvre Cap dans ton navigateur.',
    delai: 'Open Food Facts ne répond pas (délai dépassé). Réessaie.',
    off: 'Open Food Facts ne répond pas. Réessaie dans un instant.'
  };
  const msgOFF = e => (e && e.code === 'incomplet' && e.nom ? '« ' + e.nom + ' » : ' : '') + (MSG_OFF[e && e.code] || MSG_OFF.off);
  const pasDe = g => (g >= 200 ? 25 : g >= 40 ? 10 : 5);

  // Miniature carrée 128 px du plat (affichée dans le journal), JPEG léger
  function miniature(src) {
    return new Promise(ok => {
      const i = new Image();
      i.onload = () => { try { const c = document.createElement('canvas'), S2 = 128, m = Math.min(i.naturalWidth, i.naturalHeight); c.width = c.height = S2; c.getContext('2d').drawImage(i, (i.naturalWidth - m) / 2, (i.naturalHeight - m) / 2, m, m, 0, 0, S2, S2); const u = c.toDataURL('image/jpeg', 0.7); ok(u.length <= 20000 ? u : null); } catch (e) { ok(null); } };
      i.onerror = () => ok(null); i.src = src;
    });
  }
  J.ecranScan = (d, mode, slot) => {
    if (mode === 'photo' && !AI.photoDispo()) mode = 'code';
    const LC = window.CapLecteur;
    const st = { mode: mode || (AI.photoDispo() ? 'photo' : 'code'), rows: [], src: null, titre: '', apercu: null, slot: slot || E.creneauParHeure(new Date()), manuel: null, ctl: null, edition: false, stream: null, camErr: null, stopBoucle: null, lire: null, gen: 0 };
    const MODES = [['photo', 'Photo', () => icon('camera')], ['code', 'Code-barres', () => ico('code')], ['etiquette', 'Étiquette', () => ico('etiquette')]].filter(m => m[0] !== 'photo' || AI.photoDispo());
    const zone = h('div', { class: 'sc-zone' });
    const res = h('div', { class: 'sc-res', role: 'region', 'aria-label': 'Résultat' });
    const video = h('video', { class: 'sc-video', playsinline: true, muted: true, autoplay: true, 'aria-hidden': 'true' });
    const gel = h('div', { class: 'sc-gel', 'aria-hidden': 'true' });
    const flash = h('div', { class: 'sc-flash', 'aria-hidden': 'true' });
    const tabBtns = MODES.map(([k, t, ic]) => h('button', { class: 'press', type: 'button', role: 'tab', 'aria-selected': String(k === st.mode), onclick: () => choisir(k) }, ic(), h('span', null, t)));
    const fermer = () => {
      st.gen++;
      if (st.ctl) st.ctl.abort();
      arreterLecture(); camera(false);
      document.removeEventListener('keydown', esc);
      if (U.reduced()) { scr.remove(); return; }
      scr.classList.add('closing'); setTimeout(() => scr.remove(), 380);
    };
    const esc = e => { if (e.key === 'Escape') { if (scr.classList.contains('res-on')) cacherRes(); else fermer(); } };
    const scr = h('div', { class: 'sc-scr', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Scanner' },
      video, gel, flash,
      h('div', { class: 'sc-top' }, h('button', { class: 'sc-x press', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icon('close')), h('b', null, 'Scanner'), h('span', { style: 'width:36px' })),
      zone,
      h('div', { class: 'sc-tabs', role: 'tablist', 'aria-label': 'Mode de scan' }, tabBtns),
      h('div', { class: 'sc-voile', onclick: () => cacherRes() }), res);
    document.body.appendChild(scr); document.addEventListener('keydown', esc);
    const vib = ms => { try { if (navigator.vibrate) navigator.vibrate(ms || 12); } catch (e) { /* sans vibreur */ } };
    const flasher = () => { flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); };
    const figer = src => { gel.textContent = ''; if (src) { gel.appendChild(h('img', { src, alt: '' })); scr.classList.add('fige'); } else scr.classList.remove('fige'); };

    // ---------- Caméra en direct (photo et code-barres)
    const veutCamera = () => st.mode === 'code' || (st.mode === 'photo' && AI.photoDispo());
    async function camera(on) {
      if (!on) { if (st.stream) { LC.fermerCamera(st.stream); st.stream = null; video.srcObject = null; } scr.classList.remove('cam-on'); return true; }
      if (st.stream) { scr.classList.add('cam-on'); return true; }
      try { st.stream = await LC.ouvrirCamera(video); st.camErr = null; if (!scr.isConnected) { camera(false); return false; } scr.classList.add('cam-on'); return true; }
      catch (e) { st.camErr = e; return false; }
    }
    function arreterLecture() { if (st.stopBoucle) { st.stopBoucle(); st.stopBoucle = null; } }
    async function lancerLecture() {
      arreterLecture();
      if (st.mode !== 'code' || !st.stream) return;
      const g = st.gen;
      try { if (!st.lire) st.lire = await LC.creerLecteur(); } catch (e) { return; }
      if (g !== st.gen || st.mode !== 'code') return;
      st.stopBoucle = LC.boucle(video, st.lire, code => { vib(20); flasher(); const v = zone.querySelector('.sc-viseur'); if (v) v.classList.add('verrou'); setTimeout(() => chercherCode(code), 380); });
    }
    async function choisir(k) {
      st.gen++;
      if (st.ctl) st.ctl.abort();
      arreterLecture(); figer(null); st.apercu = null;
      st.mode = k; tabBtns.forEach((b, i) => b.setAttribute('aria-selected', String(MODES[i][0] === k)));
      cacherRes(true);
      if (!veutCamera()) camera(false);
      dessinerZone();
      if (veutCamera()) { const g = st.gen; const ok = await camera(true); if (g !== st.gen) return; dessinerZone(); if (ok) lancerLecture(); }
    }
    // Champ fichier caché, ouvert par un <label> (galerie, ou repli sans caméra)
    const fichier = (capture, onFile) => {
      const inp = h('input', { type: 'file', accept: 'image/*', capture: capture ? 'environment' : null, class: 'sr', id: 'sc-' + st.mode + (capture ? '-cam' : '-lib'), tabindex: '-1' });
      inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.value = ''; if (f) onFile(f); });
      return inp;
    };
    const ouvre = (inp, cls, label, ...kids) => h('label', { class: cls, for: inp.id, role: 'button', tabindex: '0', 'aria-label': label, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } } }, kids, inp);
    const coins = () => [h('i', { class: 'c1' }), h('i', { class: 'c2' }), h('i', { class: 'c3' }), h('i', { class: 'c4' })];
    const viseur = (contenu, cls) => h('div', { class: 'sc-viseur' + (cls ? ' ' + cls : '') }, coins(), contenu);
    const cible = (ic, legende) => h('div', { class: 'sc-ph' }, h('span', { class: 'sc-plus' }, ic), h('small', { class: 'sc-legende' }, legende));
    const lien = (txt, onclick) => h('button', { class: 'sc-lien press', type: 'button', onclick }, txt);
    const pilule = (txt, onStop) => h('div', { class: 'sc-statut', role: 'status' }, h('span', { class: 'sc-spin' }), h('b', null, txt), onStop ? h('button', { class: 'press', type: 'button', onclick: onStop }, 'Arrêter') : null);
    const camActive = () => !!st.stream;

    function dessinerZone(msg) {
      zone.textContent = '';
      const erreurCam = st.camErr && veutCamera() ? LC.message(st.camErr) : null;
      if (st.mode === 'photo') {
        if (!AI.photoDispo()) {
          U.add(zone, viseur(h('div', { class: 'sc-ph' }, h('span', { class: 'sc-plus' }, icon('camera')), h('small', { class: 'sc-legende' }, '[PHOTO DU REPAS]'), h('p', { class: 'sc-msg' }, 'Analyse photo indisponible : connecte ton compte Cap (Réglages) ou ouvre Cap dans l’appli Claude.'))),
            lien('Rechercher un aliment', () => { fermer(); setTimeout(() => ajouterAliment(st.slot), 60); }));
          return;
        }
        const lib = fichier(false, photoChoisie), secours = fichier(true, photoChoisie);
        const declencher = async () => {
          if (!camActive()) { secours.click(); return; }
          vib(15); flasher();
          const b = await LC.capturer(video); if (b) photoChoisie(b);
        };
        U.add(zone,
          camActive() ? viseur(h('small', { class: 'sc-legende sc-indice' }, 'Cadre ton assiette'), 'live') : ouvre(secours, 'sc-viseur', 'Prendre une photo du repas', coins(), cible(icon('plus'), '[PHOTO DU REPAS]')),
          msg || erreurCam ? h('p', { class: 'sc-msg', role: 'alert' }, msg || erreurCam) : null,
          h('div', { class: 'sc-commandes' },
            ouvre(lib, 'sc-galerie press', 'Choisir dans la galerie', ico('galerie')),
            h('button', { class: 'sc-declencheur', type: 'button', 'aria-label': 'Prendre la photo', onclick: declencher }, h('i')),
            h('span', { style: 'width:46px' })),
          h('p', { class: 'sc-pied' }, 'Photographie ton assiette de haut. Les quantités sont estimées : corrige-les avant d’ajouter.'));
      } else if (st.mode === 'code') {
        const inp = h('input', { id: 'sc-ean', inputmode: 'numeric', autocomplete: 'off', placeholder: 'Ou tape les chiffres', 'aria-label': 'Code-barres', maxlength: '14' });
        const go = () => chercherCode(inp.value.replace(/\D/g, ''));
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        const lib = fichier(false, codeDepuisPhoto);
        U.add(zone,
          camActive() ? viseur([h('span', { class: 'sc-laser' }), h('small', { class: 'sc-legende sc-indice' }, 'Vise le code-barres')], 'code live') : viseur(cible(ico('code', 'gros'), '[CODE-BARRES]'), 'code'),
          msg || erreurCam ? h('p', { class: 'sc-msg', role: 'alert' }, msg || erreurCam) : null,
          h('div', { class: 'sc-ean' }, inp, h('button', { class: 'press', type: 'button', onclick: go }, 'Chercher')),
          ouvre(lib, 'sc-lien press', 'Lire le code sur une photo', 'Lire sur une photo'),
          h('p', { class: 'sc-pied' }, 'Valeurs et note issues d’Open Food Facts : vérifie-les sur l’emballage.'));
      } else {
        const f = { n: '', k: null, p: null, c: null, f: null, g: 100 };
        const nIn = h('input', { id: 'sc-en', autocomplete: 'off', placeholder: 'Ex. Skyr nature' }); nIn.addEventListener('input', () => { f.n = nIn.value; });
        const err = h('div', { class: 'err', role: 'alert' });
        U.add(zone, h('div', { class: 'nb-carte sc-form' },
          h('div', { class: 'sc-form-h' }, ico('etiquette'), h('div', null, h('b', null, 'Recopie l’étiquette'), h('small', null, 'Valeurs nutritionnelles pour 100 g'))),
          h('label', { class: 'field', for: 'sc-en' }, 'Nom', nIn),
          h('div', { class: 'grid2' },
            h('label', { class: 'field', for: 'sc-ek' }, 'kcal / 100 g', numInput('sc-ek', null, '', v => { f.k = v; }, 'numeric')),
            h('label', { class: 'field', for: 'sc-ep' }, 'Protéines (g)', numInput('sc-ep', null, '0', v => { f.p = v; })),
            h('label', { class: 'field', for: 'sc-ec' }, 'Glucides (g)', numInput('sc-ec', null, '0', v => { f.c = v; })),
            h('label', { class: 'field', for: 'sc-ef' }, 'Lipides (g)', numInput('sc-ef', null, '0', v => { f.f = v; }))),
          h('label', { class: 'field', for: 'sc-eg' }, 'Quantité mangée (g)', numInput('sc-eg', 100, '100', v => { f.g = v; }, 'numeric')), err,
          h('button', { class: 'btn', type: 'button', onclick: () => {
            if (!f.n.trim()) { err.textContent = 'Donne un nom.'; return; }
            if (!(f.k >= 0 && f.k <= 900)) { err.textContent = 'Calories pour 100 g entre 0 et 900.'; return; }
            const p = f.p || 0, c = f.c || 0, l = f.f || 0;
            if (p + c + l > 100) { err.textContent = 'Protéines + glucides + lipides : 100 g maximum pour 100 g.'; return; }
            if (!(f.g > 0 && f.g <= 3000)) { err.textContent = 'Quantité entre 1 et 3 000 g.'; return; }
            const nom = f.n.trim().slice(0, 60);
            montrerRes([{ nom, par100: { n: nom, k: f.k, p, c, f: l }, grammes: Math.round(f.g), cuisson: 'aucune', confiance: 'haute' }], 'etiquette', nom);
          } }, 'Calculer')));
      }
    }
    // Avant le premier envoi : ce qui part, à qui, pourquoi, ce qui n'est pas analysé ; accord explicite mémorisé
    function accordPhoto() {
      return new Promise(ok => {
        const g = st.gen;
        figer(st.apercu); zone.textContent = '';
        const coche = h('input', { type: 'checkbox', id: 'sc-ok' });
        const go = h('button', { class: 'btn', type: 'button', disabled: true }, 'Analyser ma photo');
        coche.addEventListener('change', () => { go.disabled = !coche.checked; });
        go.addEventListener('click', async () => { go.disabled = true; try { await U.savePrefs({ consentScan: { accepte: new Date().toISOString() } }); } catch (e) { /* l'accord vaut pour cette analyse */ } ok(g === st.gen); });
        U.add(zone, h('div', { class: 'sc-accord', role: 'group', 'aria-label': 'Avant l’envoi de la photo' },
          h('div', { class: 'sc-accord-t' },
          h('p', null, h('b', null, 'Ce qui est envoyé : '), 'cette photo, réduite, à Claude (Anthropic) via ton compte, uniquement pour estimer les aliments visibles et leurs quantités. Elle n’est pas gardée par Cap.'),
          h('p', null, h('b', null, 'Ce qui n’est pas analysé : '), 'l’huile, le beurre et les sauces cachés, le poids exact, ta santé.'),
          h('p', null, h('b', null, 'Ensuite : '), 'tu vérifies et corriges chaque aliment ; Cap recalcule les totaux ; rien n’est enregistré sans ta validation.')),
          h('label', { class: 'sc-accord-c', for: 'sc-ok' }, coche, h('span', null, 'J’accepte d’envoyer cette photo à Claude pour l’analyser.')),
          go, h('button', { class: 'sc-lien press', type: 'button', onclick: () => ok(false) }, 'Annuler')));
      });
    }
    async function photoChoisie(file) {
      try { const r = await AI.preparer(file); st.blob = r.blob; st.apercu = r.apercu; } catch (e) { dessinerZone('Photo illisible, essaie une autre.'); return; }
      if (!(S().prefs || {}).consentScan && !(await accordPhoto())) { figer(null); st.apercu = null; dessinerZone(); return; }
      if (window.CapSon) window.CapSon.jouer('ouverture');
      const g = ++st.gen;
      st.ctl = new AbortController();
      figer(st.apercu); scr.classList.add('analyse');
      const MO = window.CapMotion, t0 = Date.now(), b = MO ? MO.texteReflexion(['Je repère les aliments…', 'J’estime les quantités…', 'Je calcule les calories…', 'Presque fini…']) : h('b', null, 'Analyse du repas…');
      zone.textContent = '';
      const p = pilule('', () => st.ctl.abort()); p.replaceChild(b, p.querySelector('b'));
      U.add(zone, viseur(null, 'live'), p);
      const iv = setInterval(() => { if (!MO) b.textContent = 'Analyse du repas… ' + Math.round((Date.now() - t0) / 1000) + ' s'; }, 1000);
      // écran d'analyse : la photo et les étapes qui se cochent (analyse.js)
      const anim = window.CapAnalyse ? window.CapAnalyse.lancer({ image: st.apercu, onAnnuler: () => st.ctl.abort() }) : null;
      try {
        const r = await AI.analyserRepas(st.blob, st.ctl.signal);
        if (g !== st.gen) { if (anim) anim.fermer(); return; }
        if (anim) await anim.terminer();
        const rows = r.aliments.map(a => { const bb = F.parNom(a.nom); const garder = bb && ['Plats', 'Sucré', 'Boissons', 'Laitiers', 'Fruits'].indexOf(bb.cat) < 0 && bb.id !== 'frites'; return { nom: bb ? bb.n : a.nom, grammes: a.grammes, cuisson: bb ? (garder ? a.cuisson : 'aucune') : a.cuisson, confiance: a.confiance, par100: bb || a.par100 }; });
        if (!rows.length) { figer(null); dessinerZone(r.remarque || 'Aucun aliment reconnu. Essaie une autre photo.'); return; }
        dessinerZone();
        vib(20);
        montrerRes(rows, 'scan', rows.map(x => x.nom).join(', '), r.remarque);
      } catch (e) { if (anim) anim.fermer(); if (g === st.gen) { figer(null); dessinerZone(AI.erreur(e)); } }
      finally { clearInterval(iv); scr.classList.remove('analyse'); }
    }
    async function codeDepuisPhoto(file) {
      try {
        if (!st.lire) st.lire = await LC.creerLecteur();
        const bmp = await createImageBitmap(file);
        const code = await st.lire(bmp, { bande: false });
        if (!code) { dessinerZone('Aucun code-barres lu sur la photo. Rapproche-toi ou tape les chiffres.'); lancerLecture(); return; }
        vib(20); chercherCode(code);
      } catch (e) { dessinerZone('Lecture impossible. Tape les chiffres.'); lancerLecture(); }
    }
    async function chercherCode(code) {
      if (!/^\d{8,14}$/.test(code)) { dessinerZone('Un code-barres a 8 à 14 chiffres.'); return; }
      arreterLecture();
      const g = ++st.gen;
      st.ctl = new AbortController();
      zone.textContent = ''; U.add(zone, viseur(null, 'code live verrou'), (() => { const p = pilule('', () => st.ctl.abort()); if (window.CapMotion) p.replaceChild(window.CapMotion.texteReflexion(['Recherche du produit…', 'Lecture de la fiche…', 'Calcul de la note…']), p.querySelector('b')); else p.querySelector('b').textContent = 'Recherche du produit…'; return p; })());
      let delai = false; const minuteur = setTimeout(() => { delai = true; st.ctl.abort(); }, 12000);
      try { const row = await produitOFF(code, st.ctl.signal); if (g !== st.gen) return; dessinerZone(); montrerRes([row], 'off', row.nom); }
      catch (e) { if (g !== st.gen) return; dessinerZone(delai ? MSG_OFF.delai : e && e.name === 'AbortError' ? null : msgOFF(e)); lancerLecture(); }
      finally { clearTimeout(minuteur); }
    }

    // ---------- Panneau résultat
    const sommeG = () => st.rows.reduce((s, r) => s + (r.grammes || 0), 0);
    const estime = () => E.totaux(st.rows.map(r => E.entreeDepuisAliment(r.par100, r.grammes, r.cuisson)));
    const valeurs = () => {
      if (!st.manuel) return estime();
      const f = st.manuel.g0 ? sommeG() / st.manuel.g0 : 1;
      return { k: Math.round(st.manuel.k * f), p: Math.round(st.manuel.p * f * 10) / 10, c: Math.round(st.manuel.c * f * 10) / 10, f: Math.round(st.manuel.f * f * 10) / 10 };
    };
    const affiches = {};
    function anime(el, cle, to, fmt) {
      const from = affiches[cle]; affiches[cle] = to;
      if (from === undefined || from === to || U.reduced()) { el.textContent = fmt(to); return; }
      const t0 = performance.now(), D = 420;
      el.textContent = fmt(from);
      const step = now => { if (affiches[cle] !== to) return; const x = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - x, 3); el.textContent = fmt(from + (to - from) * e); if (x < 1 && el.isConnected) requestAnimationFrame(step); };
      requestAnimationFrame(step);
      // Valeur finale garantie même si le navigateur suspend les animations (onglet en arrière-plan)
      setTimeout(() => { if (affiches[cle] === to) el.textContent = fmt(to); }, D + 80);
    }
    function montrerRes(rows, src, titre, remarque) {
      st.rows = rows; st.src = src; st.titre = titre; st.manuel = null; st.edition = false; st.remarque = remarque || '';
      Object.keys(affiches).forEach(k => { affiches[k] = 0; });
      dessinerRes();
      scr.classList.add('res-on');
      setTimeout(() => { const b = res.querySelector('.sc-ajout'); if (b) b.focus({ preventScroll: true }); }, 380);
    }
    // Fermer le résultat relance la visée (code-barres) ou la caméra (photo)
    function cacherRes(sansRelance) {
      const etait = scr.classList.contains('res-on');
      scr.classList.remove('res-on');
      if (sansRelance || !etait) return;
      st.gen++; figer(null); st.apercu = null; dessinerZone(); lancerLecture();
    }
    function dessinerRes() {
      res.textContent = '';
      const ORDRE_CONF = ['faible', 'moyenne', 'haute'];
      const conf = st.rows.map(r => r.confiance).filter(c => ORDRE_CONF.indexOf(c) >= 0).sort((a, b) => ORDRE_CONF.indexOf(a) - ORDRE_CONF.indexOf(b))[0];
      const caps = st.manuel ? 'Saisi à la main' : st.src === 'scan' ? 'Détecté' + (conf ? ' · confiance ' + conf : '') : st.src === 'off' ? 'Open Food Facts' : 'Étiquette';
      const kEl = h('b', { class: 'num' }), mEls = { p: h('b', { class: 'num' }), c: h('b', { class: 'num' }), f: h('b', { class: 'num' }) };
      const add = h('button', { class: 'btn sc-ajout', type: 'button' }, 'Ajouter au journal');
      const maj = () => {
        const v = valeurs();
        anime(kEl, 'k', v.k, x => fr(Math.round(x)));
        ['p', 'c', 'f'].forEach(k => anime(mEls[k], k, v[k], x => fr(Math.round(x * 10) / 10, 1) + ' g'));
        add.disabled = !st.rows.length || st.rows.some(r => !(r.grammes > 0 && r.grammes <= 3000));
      };
      const ligne = (r, i) => {
        const gEl = h('b', { class: 'num' }, fr(r.grammes) + ' g');
        const bouge = s => { r.grammes = Math.max(5, Math.min(3000, Math.round((r.grammes || 0) + s * pasDe(r.grammes || 0)))); gEl.textContent = fr(r.grammes) + ' g'; gEl.classList.remove('pop'); void gEl.offsetWidth; gEl.classList.add('pop'); maj(); };
        return h('div', { class: 'sc-ligne', style: '--i:' + i },
          h('span', { class: 'sc-ligne-n' }, r.nom),
          h('div', { class: 'sc-qte' },
            h('button', { class: 'press', type: 'button', 'aria-label': 'Moins de ' + r.nom, onclick: () => bouge(-1) }, icon('minus')), gEl,
            h('button', { class: 'press', type: 'button', 'aria-label': 'Plus de ' + r.nom, onclick: () => bouge(1) }, icon('plus'))));
      };
      // Saisie à la main : remplace l'estimation (les +/− l'ajustent ensuite au prorata des grammes)
      const edit = h('div', { class: 'sc-edit', hidden: !st.edition });
      if (st.edition) {
        const v = valeurs(), m = { k: v.k, p: v.p, c: v.c, f: v.f }, err = h('div', { class: 'err', role: 'alert' });
        U.add(edit, h('div', { class: 'sc-edit-g' },
          h('label', { class: 'field', for: 'sc-mk' }, 'kcal', numInput('sc-mk', m.k, '', x => { m.k = x; }, 'numeric')),
          h('label', { class: 'field', for: 'sc-mp' }, 'P (g)', numInput('sc-mp', m.p, '', x => { m.p = x; })),
          h('label', { class: 'field', for: 'sc-mc' }, 'G (g)', numInput('sc-mc', m.c, '', x => { m.c = x; })),
          h('label', { class: 'field', for: 'sc-mf' }, 'L (g)', numInput('sc-mf', m.f, '', x => { m.f = x; }))), err,
          h('div', { class: 'sc-edit-b' },
            st.manuel ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => { st.manuel = null; st.edition = false; dessinerRes(); } }, 'Revenir à l’estimation') : null,
            h('button', { class: 'btn small', type: 'button', onclick: () => {
              if (!(m.k >= 0 && m.k <= 5000)) { err.textContent = 'Calories entre 0 et 5 000.'; return; }
              if ([m.p, m.c, m.f].some(x => !(x >= 0 && x <= 500))) { err.textContent = 'Macros entre 0 et 500 g.'; return; }
              st.manuel = { k: Math.round(m.k), p: m.p, c: m.c, f: m.f, g0: sommeG() }; st.edition = false; dessinerRes();
            } }, 'Valider')));
      }
      add.addEventListener('click', async () => {
        add.disabled = true;
        const j = journal(jour), ts = new Date().toISOString(), conf = st.src === 'scan' ? null : 'haute', n0 = j.items.length;
        if (st.manuel) { const v = valeurs(); j.items.push(Object.assign({ n: st.titre.slice(0, 60), q: sommeG() }, v, { id: U.uid(), slot: st.slot, src: st.src, conf, ts })); }
        else st.rows.forEach(r => { const e = E.entreeDepuisAliment(r.par100, r.grammes, r.cuisson); if (r.code) e.code = r.code; j.items.push(Object.assign(e, { id: U.uid(), slot: st.slot, src: st.src, conf: r.confiance || conf, ts })); });
        if (st.src === 'scan' && st.apercu && j.items[n0]) { const m = await miniature(st.apercu); if (m) j.items[n0].img = m; }
        try { await saveJournal(jour, j); fermer(); U.toast('Ajouté au journal · ' + fr(valeurs().k) + ' kcal'); if (window.CapSon) window.CapSon.jouer('valider'); }
        catch (e) { add.disabled = false; U.toast('Échec, réessaie'); }
      });
      const boite = (lbl, el) => h('div', { class: 'sc-boite' }, h('small', null, lbl), el);
      U.add(res,
        h('div', { class: 'grab' }),
        st.src === 'scan' && st.apercu ? h('img', { class: 'sc-res-img', src: st.apercu, alt: 'Photo analysée' }) : null,
        h('div', { class: 'sc-res-h' }, h('div', { style: 'min-width:0' }, h('p', { class: 'sc-caps' }, caps), h('h3', null, st.titre)), h('div', { class: 'sc-kcal' }, kEl, h('span', null, 'kcal'))),
        st.src === 'off' && st.rows[0] && st.rows[0].qualite ? carteQualite(st.rows[0].qualite) : null,
        h('div', { class: 'sc-lignes' }, st.rows.map(ligne)),
        h('div', { class: 'sc-boites' }, boite('Protéines', mEls.p), boite('Glucides', mEls.c), boite('Lipides', mEls.f)),
        edit,
        h('div', { class: 'sc-actions' },
          h('button', { class: 'sc-modif press', type: 'button', 'aria-expanded': String(st.edition), onclick: () => { st.edition = !st.edition; dessinerRes(); } }, icon('edit'), st.edition ? 'Fermer' : 'Modifier'),
          add));
      maj();
    }
    choisir(st.mode);
  };

  // ================================================================ Activités
  function ajouterActivite(d) {
    const st = { type: null, min: 30, hors: true };
    const prog = d.prog && d.prog.ok ? d.prog : null;
    const jsem = new Date(jour + 'T12:00').getDay();
    const defHors = type => !((type === 'muscu' && prog && prog.planning.some(p => p.jour === jsem)) || (type === 'foot' && (d.p.autreSport || 0) > 0));
    const kgv = poidsActuel();
    const res = h('div', { class: 'note' });
    const draw = () => { res.textContent = ''; if (!st.type) { U.add(res, 'Choisis une activité.'); return; } const k = E.kcalActivite(st.type, st.min, kgv); U.add(res, h('b', null, '≈ ' + k + ' kcal'), ' dépensées en plus du repos (MET ' + String(E.ACTIVITES[st.type][1]).replace('.', ',') + ' − 1) × ' + fr(kgv, 1) + ' kg × ' + st.min + ' min. Estimation à ±20 %.'); save.disabled = false; };
    const sw = h('div');
    const drawSw = () => { sw.textContent = ''; U.add(sw, h('div', { class: 'panel flush' }, interrupteur('En plus de mon programme', 'Ton objectif inclut déjà tes séances prévues' + ((d.p.autreSport || 0) > 0 ? ' et ton autre sport' : '') + '. Coche seulement si c’est en plus.', st.hors, v => { st.hors = v; drawSw(); }))); };
    const ctx = { A: st, onChange: [], changed() { draw(); } };
    const types = U.choices(ctx, 'type', Object.keys(E.ACTIVITES).map(k => ({ v: k, t: E.ACTIVITES[k][0] })), { grid: true, onPick: v => { st.hors = defHors(v); drawSw(); } });
    const r = U.Ruler({ min: 5, max: 300, step: 5, unit: 'min', label: 'Durée', value: 30, start: 30, px: 10, onChange: v => { st.min = v; draw(); } });
    let close;
    const save = h('button', { class: 'btn', type: 'button', disabled: true, onclick: async () => {
      const j = journal(jour); j.activites.push({ id: U.uid(), type: st.type, n: E.ACTIVITES[st.type][0], min: st.min, kcal: E.kcalActivite(st.type, st.min, kgv), hors: st.hors });
      try { await saveJournal(jour, j); close(); U.toast('Activité enregistrée'); } catch (e) { U.toast('Échec, réessaie'); }
    } }, 'Enregistrer');
    close = U.sheet('Activité', [types, r.el, sw, res, save, h('p', { class: 'foot muted' }, S().prefs.bonusActivite ? 'Option active : 50 % des activités « en plus » s’ajoutent à ton objectif du jour.' : 'Les calories d’activité ne s’ajoutent pas à ton objectif (option dans Réglages › Nutrition).')], { focus: false });
    drawSw(); draw(); save.disabled = !st.type;
  }
  function listeActivites(d) {
    const j = journal(jour);
    let close;
    close = U.sheet('Activités du jour', [h('div', { class: 'panel flush' }, j.activites.map(a => h('div', { class: 'cell' }, h('span', { class: 'lbl' }, a.n, h('small', null, a.min + ' min · ≈ ' + a.kcal + ' kcal' + (a.hors === false ? ' · déjà dans ton programme' : ''))),
      h('button', { class: 'round press', type: 'button', style: 'width:32px;height:32px;background:var(--fill)', 'aria-label': 'Supprimer ' + a.n, onclick: async () => { const jj = journal(jour); jj.activites = jj.activites.filter(x => x.id !== a.id); try { await saveJournal(jour, jj); close(); U.toast('Supprimé'); } catch (e) { U.toast('Échec, réessaie'); } } }, icon('trash'))))),
      h('button', { class: 'btn tinted', type: 'button', onclick: () => { close(); ajouterActivite(d); } }, icon('plus'), 'Ajouter une activité')]);
  }

  // ================================================================ Calendrier
  function calendrier() {
    let m = new Date(jour + 'T12:00'); m.setDate(1);
    const box = h('div');
    let close;
    const draw = () => {
      box.textContent = '';
      const y = m.getFullYear(), mo = m.getMonth(), t = today();
      const first = (new Date(y, mo, 1).getDay() + 6) % 7, n = new Date(y, mo + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < first; i++) cells.push(h('span'));
      for (let dd = 1; dd <= n; dd++) {
        const id = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
        const j = S().journaux[id], has = j && (j.items || []).length;
        cells.push(h('button', { class: 'calday' + (id === jour ? ' on' : '') + (has ? ' has' : ''), type: 'button', disabled: id > t, 'aria-label': longDate(id) + (has ? ', données' : ''), onclick: () => { jour = id; close(); U.refresh(); } }, String(dd), h('i')));
      }
      const nextOk = new Date(y, mo + 1, 1) <= new Date();
      U.add(box, h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px' }, h('button', { class: 'round press', type: 'button', style: 'background:var(--fill)', 'aria-label': 'Mois précédent', onclick: () => { m = new Date(y, mo - 1, 1); draw(); } }, icon('back')), h('b', null, m.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })), h('button', { class: 'round press', type: 'button', style: 'background:var(--fill)', disabled: !nextOk, 'aria-label': 'Mois suivant', onclick: () => { m = new Date(y, mo + 1, 1); draw(); } }, icon('chev'))),
        h('div', { class: 'calgrid' }, ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => h('small', null, x)), cells),
        h('p', { class: 'foot muted', style: 'margin-top:8px' }, 'Point : au moins un aliment noté ce jour-là.'));
    };
    close = U.sheet('Historique', box, { focus: false });
    draw();
  }

  // ================================================================ Progrès
  // Progression : d'abord le MESURÉ (dernière pesée, combien de mesures, depuis quand), puis la TENDANCE mesurée,
  // puis la LECTURE de Cap (étiquetée comme telle), puis la courbe ; le reste est replié.
  J.viewProgres = d => {
    const p = d.p, ph = d.phys, out = [];
    out.push(U.largeTitle('Progression', null, h('button', { class: 'btn small', type: 'button', onclick: () => U.addPesee() }, icon('plus'), 'Pesée')));
    if (!ph || !ph.ok) { out.push(h('div', { class: 'vide' }, h('p', null, ph ? ph.message : 'Il manque des réponses pour suivre ta progression.'), h('button', { class: 'btn', type: 'button', onclick: () => U.startOnboarding(Object.assign({}, S().profil), { only: U.missingSteps(), fresh: true }) }, 'Compléter mes réponses'))); return out; }
    const all = S().pesees.filter(r => typeof r.poids === 'number').slice().sort((a, b) => a.date.localeCompare(b.date));
    const tr = E.tendance(S().pesees), last = tr.dernier;
    if (!last) {
      out.push(h('div', { class: 'vide pr-vide' }, h('p', { class: 'vide-t' }, 'Ta progression commence par une mesure.'), h('p', null, 'Une pesée par semaine, le matin à jeun, suffit. Cap ne trace rien tant que rien n’est mesuré.'), h('button', { class: 'btn', type: 'button', onclick: () => U.addPesee() }, 'Faire ma première pesée')));
    } else {
      const ecart = all.length > 1 ? last.poids - all[0].poids : null;
      out.push(h('section', { class: 'pr-hero', 'aria-labelledby': 'pr-h' },
        h('p', { class: 'pr-k' }, 'Pesée du ' + U.fmtD(last.date)),
        h('h2', { id: 'pr-h', class: 'pr-poids num' }, U.wfmt(last.poids)),
        h('p', { class: 'pr-sous' }, (ecart !== null ? h('b', { class: 'pr-ecart ' + (ecart < 0 ? 'bas' : ecart > 0 ? 'haut' : '') }, (ecart > 0 ? '+' : ecart < 0 ? '−' : '') + U.wfmt(Math.abs(ecart)).replace(/^0,0 /, '0 ')) : null), ' ' + all.length + ' pesée' + (all.length > 1 ? 's' : '') + ' depuis le ' + U.fmtD(all[0].date))));
      // Tendance mesurée, puis lecture
      let lecture = null;
      if (tr.rythme !== null && ph.planPossible && p.objectif !== 'maintenir') {
        const r = tr.rythme, target = ph.rythmeEffectif;
        if (p.objectif === 'perdre') lecture = r < -ph.max - 0.1 ? ['Plus rapide que le maximum prudent. Ajoute environ 200 kcal par jour.', 'bad'] : r <= target * 0.5 ? ['Tu suis le rythme prévu.', 'good'] : ['Plus lent que prévu. Si ça dure 3 semaines, retire environ 150 kcal par jour.', 'warn'];
        else lecture = r > ph.max + 0.1 ? ['Prise plus rapide que prévu : retire environ 150 kcal par jour.', 'warn'] : r >= target * 0.5 ? ['Tu suis le rythme prévu.', 'good'] : ['Prise plus lente que prévu : ajoute environ 150 kcal par jour.', 'warn'];
      }
      const K = window.CapKit;
      const depart = all[0].poids, cibleOk = p.objectif !== 'maintenir' && ph.planPossible && ph.cible;
      const parcouru = cibleOk && depart !== ph.cible ? Math.max(0, Math.min(1, (depart - last.poids) / (depart - ph.cible))) : null;
      out.push(h('section', { class: 'pr-kpi', 'aria-label': 'Indicateurs mesurés' },
        K.tuile({ mod: 'corps', icone: 'chart', titre: 'Tendance', valeur: tr.rythme === null ? '–' : (tr.rythme > 0 ? '+' : '') + fr(U.unite() === 'lb' ? tr.rythme * U.LB : tr.rythme, 2), sous: tr.rythme === null ? 'Pas encore calculable' : U.unite() + ' par semaine', vide: tr.rythme === null }),
        K.tuile({ mod: 'corps', icone: 'target', titre: 'Objectif', valeur: p.objectif === 'maintenir' ? 'Maintien' : ph.planPossible ? U.wfmt(ph.cible) : 'À revoir', sous: parcouru !== null ? Math.round(parcouru * 100) + ' %' + (ph.semaines ? ' · plan ' + ph.semaines + ' sem.' : '') : '', visuel: parcouru !== null ? h('i', { class: 'jr-jauge', 'aria-hidden': 'true' }, h('i', { style: 'width:' + parcouru * 100 + '%;background:var(--corps)' })) : null })));
      if (lecture) out.push(h('div', { class: 'pr-lecture ' + lecture[1], role: 'note' }, h('span', null, lecture[0])));
      else if (tr.rythme === null) out.push(h('p', { class: 'sr' }, 'Tendance : pas encore calculable, il faut deux pesées à au moins une semaine d’écart.'));
      const range = U.segments([[30, '1 mois'], [90, '3 mois'], [3650, 'Tout']], plageProgres, v => { plageProgres = v; U.refresh(); }, 'Période de la courbe', 'per');
      out.push(h('section', { class: 'pr-courbe carte', 'aria-labelledby': 'pr-c' }, h('div', { class: 'pr-courbe-h' }, h('h2', { id: 'pr-c', class: 'kt-h' }, 'Courbe'), range), h('div', { class: 'chart' }, courbePoids(d)),
        h('div', { class: 'pr-leg' }, h('span', null, h('i', { class: 'l-plein' }), 'Pesées'), ph.planPossible && p.objectif !== 'maintenir' ? h('span', null, h('i', { class: 'l-point' }), 'Plan') : null, K.info('Lire la courbe', ['Trait plein : tes pesées. Pointillés : le plan, jamais un résultat.', 'Le poids varie de 1 à 2 kg d’un jour à l’autre (eau, sel, repas) : seule la tendance sur plusieurs semaines compte.']))));
    }
    // Détails, regroupés sous une seule ligne
    const i0 = out.length;
    const cj = E.cibleJour(ph, p.objectifsPerso);
    const bs = E.bilanSemaine(S().journaux, cj.kcal, S().pesees, today());
    out.push(h('details', { class: 'pg-det' }, h('summary', null, 'Calories, 7 derniers jours'), h('div', { class: 'chart' }, barres(bs, cj.kcal)), h('p', { class: 'sub' }, bs.message), h('p', { class: 'foot muted' }, 'Jours sans repas noté : rien n’est estimé.')));
    const joursData = Object.keys(S().journaux).filter(k => (S().journaux[k].items || []).length);
    const jl = E.jalons(S().pesees, p.poids, ph.cible, E.serie(joursData, today()));
    if (jl.length) out.push(h('details', { class: 'pg-det' }, h('summary', null, 'Jalons atteints (' + jl.length + ')'), h('ul', { class: 'td-liste' }, jl.map(x => h('li', { class: 'pr-jalon' }, h('span', null, x.t), h('span', { class: 'muted' }, x.date ? U.fmtD(x.date) : ''))))));
    const tours = S().pesees.filter(r => r.tour).sort((a, b) => b.date.localeCompare(a.date));
    if (tours.length) out.push(h('details', { class: 'pg-det' }, h('summary', null, 'Tour de taille (' + tours.length + ' mesure' + (tours.length > 1 ? 's' : '') + ')'), h('ul', { class: 'td-liste' }, tours.slice(0, 12).map(r => h('li', { class: 'pr-jalon' }, h('span', null, U.fmtD(r.date)), h('b', { class: 'num' }, fr(r.tour, 1) + ' cm'))))));
    out.push(h('details', { class: 'pg-det' }, h('summary', null, 'Ton plan calculé'), h('ul', { class: 'td-liste' },
      h('li', { class: 'pr-jalon' }, h('span', null, 'Dépense estimée'), h('b', { class: 'num' }, fr(ph.tdee) + ' kcal/j')),
      h('li', { class: 'pr-jalon' }, h('span', null, 'Objectif calorique' + (cj.perso ? ' (personnalisé)' : '')), h('b', { class: 'num' }, fr(cj.kcal) + ' kcal/j')),
      h('li', { class: 'pr-jalon' }, h('span', null, 'Protéines · glucides · lipides'), h('b', { class: 'num' }, cj.macros.prot + ' · ' + cj.macros.glu + ' · ' + cj.macros.lip + ' g')),
      h('li', { class: 'pr-jalon' }, h('span', null, 'IMC'), h('b', { class: 'num' }, fr(ph.imc, 1)))),
      h('p', { class: 'foot muted' }, ph.imcNote), U.howBtn('Objectif calorique', ph.calcul),
      ph.etapes.length && ph.planPossible ? h('ul', { class: 'td-liste' }, ph.etapes.slice(0, 6).map(e => h('li', { class: 'pr-jalon' }, h('span', null, 'Semaine ' + e.semaine + ' (estimation)'), h('b', { class: 'num' }, '≈ ' + U.wfmt(e.poids))))) : null));
    const rows = S().pesees.slice().sort((a, b) => b.date.localeCompare(a.date));
    if (rows.length) out.push(h('details', { class: 'pg-det' }, h('summary', null, 'Toutes les pesées (' + rows.length + ')'), h('ul', { class: 'td-liste' }, rows.map(r => h('li', { class: 'pg-log' }, h('span', { class: 'td-l' }, h('b', { class: 'num' }, U.wfmt(r.poids)), h('small', null, U.fmtD(r.date) + (r.tour ? ' · tour de taille ' + fr(r.tour, 1) + ' cm' : '') + (r.note ? ' · ' + r.note : ''))), h('button', { class: 'round press pg-del', type: 'button', 'aria-label': 'Supprimer la pesée du ' + U.fmtD(r.date), onclick: () => U.confirmDel(() => U.remove('pesees', r.id)) }, icon('trash')))))));
    out.push(U.plus(out.splice(i0)));
    return out;
  };
  function courbePoids(d) {
    const ph = d.phys, p = d.p, lb = U.unite() === 'lb', k = lb ? U.LB : 1;
    const all = S().pesees.filter(r => typeof r.poids === 'number').slice().sort((a, b) => a.date.localeCompare(b.date));
    if (!all.length) return h('p', { class: 'foot muted' }, 'Ta courbe apparaîtra après ta première pesée.');
    const from = U.dayId(new Date(Date.now() - plageProgres * 864e5));
    const rows = all.filter(r => r.date >= from); if (!rows.length) return h('p', { class: 'foot muted' }, 'Aucune pesée sur cette période.');
    const first = all[0];
    const W = 340, H = 190, pl = 36, pr = 10, pt = 12, pb = 24;
    const t0 = new Date(rows[0].date + 'T12:00').getTime();
    const proj = ph.planPossible && p.objectif !== 'maintenir' && ph.semaines;
    const tProjEnd = new Date(first.date + 'T12:00').getTime() + (proj ? Math.min(ph.semaines, 52) : 0) * 7 * 864e5;
    const tEnd = Math.max(new Date(rows[rows.length - 1].date + 'T12:00').getTime(), Math.min(tProjEnd, t0 + plageProgres * 864e5), t0 + 14 * 864e5);
    const projAt = t => first.poids + ph.rythmeEffectif * Math.min(ph.semaines, 52, Math.max(0, (t - new Date(first.date + 'T12:00').getTime()) / (7 * 864e5)));
    const vals = rows.map(r => r.poids).concat(proj ? [projAt(t0), projAt(tEnd)] : []).map(v => v * k);
    const lo = Math.floor(Math.min.apply(null, vals) - 1), hi = Math.ceil(Math.max.apply(null, vals) + 1);
    const x = t => pl + (t - t0) / (tEnd - t0 || 1) * (W - pl - pr), y = v => pt + (hi - v * k) / (hi - lo) * (H - pt - pb);
    const stepV = Math.max(1, Math.ceil((hi - lo) / 5));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Poids mesuré et projection">';
    for (let v = lo; v <= hi; v += stepV) s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v / k) + '" y2="' + y(v / k) + '" stroke="var(--line)"/><text x="' + (pl - 6) + '" y="' + (y(v / k) + 3.5) + '" text-anchor="end">' + v + '</text>';
    if (proj) s += '<line x1="' + x(t0) + '" y1="' + y(projAt(t0)) + '" x2="' + x(tEnd) + '" y2="' + y(projAt(tEnd)) + '" stroke="var(--body)" stroke-width="2" stroke-dasharray="5 5" opacity=".8"/>';
    const pts = rows.map(r => [x(new Date(r.date + 'T12:00').getTime()), y(r.poids)]);
    if (pts.length > 1) s += '<polyline points="' + pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') + '" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    pts.forEach((q, i) => { s += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + (i === pts.length - 1 ? 4.5 : 3) + '" fill="var(--ink)" stroke="var(--surface)" stroke-width="1.5"/>'; });
    s += '<text x="' + pl + '" y="' + (H - 6) + '">' + U.fmtD(rows[0].date) + '</text><text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + U.fmtD(U.dayId(new Date(tEnd))) + '</text></svg>';
    return h('div', { html: s });
  }
  function barres(bs, cible) {
    const W = 340, H = 170, pl = 8, pr = 8, pt = 16, pb = 26;
    const max = Math.max(cible * 1.2, ...bs.jours.map(j => j.kcal || 0));
    const bw = (W - pl - pr) / 7;
    const y = v => pt + (1 - v / max) * (H - pt - pb);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Calories des 7 derniers jours">';
    s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(cible) + '" y2="' + y(cible) + '" stroke="var(--ink)" stroke-dasharray="3 4" opacity=".5"/><text x="' + (W - pr) + '" y="' + (y(cible) - 4) + '" text-anchor="end">objectif ' + fr(cible) + '</text>';
    bs.jours.forEach((j, i) => {
      const cx = pl + bw * i + bw / 2, w = bw * 0.56;
      if (j.renseigne) s += '<rect x="' + (cx - w / 2) + '" y="' + y(j.kcal) + '" width="' + w + '" height="' + (H - pb - y(j.kcal)) + '" rx="6" fill="' + (j.kcal > cible * 1.05 ? 'var(--bad)' : 'var(--body)') + '"/>';
      else s += '<rect x="' + (cx - w / 2) + '" y="' + (H - pb - 34) + '" width="' + w + '" height="34" rx="6" fill="none" stroke="var(--faint)" stroke-dasharray="3 3"/><text x="' + cx + '" y="' + (H - pb - 13) + '" text-anchor="middle">—</text>';
      s += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + new Date(j.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3) + '</text>';
    });
    return h('div', { html: s + '</svg>' });
  }
  J.supprimerAsset = async id => { if (assets && id) { try { await assets.delete(id); } catch (e) { /* déjà supprimé */ } } };

  // ================================================================ Réglages nutrition
  J.reglagesNutrition = d => {
    const p = d.p, prefs = S().prefs, ph = d.phys;
    const row = (t, val, fn) => h('button', { class: 'cell', type: 'button', onclick: fn }, h('span', { class: 'lbl' }, t), h('span', { class: 'val' }, val), icon('chev', 'chev'));
    const cj = ph && ph.ok ? E.cibleJour(ph, p.objectifsPerso) : null;
    return [h('details', { class: 'pf-rep' }, h('summary', null, 'Nutrition'), h('div', { class: 'panel flush' },
      cj ? row('Objectifs quotidiens', fr(cj.kcal) + ' kcal' + (cj.perso ? ' · perso' : ''), () => U.editerObjectifs(p, ph, null, v => U.saveProfil({ objectifsPerso: v }))) : null,
      row('Alimentation', (F.REGIMES[p.regime || 'omnivore'] || F.REGIMES.omnivore)[0], () => U.editStep('regime')),
      interrupteur('Mode simple', 'Accueil : calories et protéines seulement', !!p.modeSimple, v => U.saveProfil({ modeSimple: v })),
      interrupteur('Poids en livres (lb)', 'Les données restent enregistrées en kg', p.unites === 'lb', v => U.saveProfil({ unites: v ? 'lb' : 'kg' })),
      interrupteur('Ajouter les calories d’activité', 'Hors programme · 50 % de l’estimation', !!prefs.bonusActivite, v => U.savePrefs({ bonusActivite: v })),
      interrupteur('Reporter les calories non mangées', 'Jusqu’à 200 kcal, si la veille est notée', !!prefs.report, v => U.savePrefs({ report: v })),
      U.cellKV('Objectif d’eau', fr(E.objectifEau(poidsActuel())) + ' ml (30 ml par kg)'),
      row('Mes aliments et recettes', (S().perso.length + S().recettes.length) + '', () => mesAliments())))];
  };
  function mesAliments() {
    let close;
    const body = () => [
      S().perso.length ? h('div', { class: 'sec' }, h('div', { class: 'cap' }, 'Mes aliments'), h('div', { class: 'panel flush' }, S().perso.map(a => h('div', { class: 'cell' }, h('button', { class: 'lbl', type: 'button', style: 'background:none;border:0;text-align:left;padding:0', onclick: () => { close(); creerAliment(a); } }, a.n, h('small', null, fr(a.k) + ' kcal / 100 g')), h('button', { class: 'round press', type: 'button', style: 'width:32px;height:32px;background:var(--fill)', 'aria-label': 'Supprimer ' + a.n, onclick: () => { close(); U.confirmDel(() => U.remove('aliments', a.id)); } }, icon('trash')))))) : null,
      S().recettes.length ? h('div', { class: 'sec' }, h('div', { class: 'cap' }, 'Mes recettes'), h('div', { class: 'panel flush' }, S().recettes.map(r => h('div', { class: 'cell' }, h('button', { class: 'lbl', type: 'button', style: 'background:none;border:0;text-align:left;padding:0', onclick: () => { close(); creerRecette(r); } }, r.n, h('small', null, fr(r.k) + ' kcal / portion · ' + r.portions + ' portions')), h('button', { class: 'round press', type: 'button', style: 'width:32px;height:32px;background:var(--fill)', 'aria-label': 'Supprimer ' + r.n, onclick: () => { close(); U.confirmDel(() => U.remove('recettes', r.id)); } }, icon('trash')))))) : null,
      !S().perso.length && !S().recettes.length ? h('p', { class: 'muted sub' }, 'Aucun aliment ni recette créés.') : null,
      h('div', { class: 'row-btns' }, h('button', { class: 'btn small secondary', type: 'button', onclick: () => { close(); creerAliment(); } }, 'Créer un aliment'), h('button', { class: 'btn small secondary', type: 'button', onclick: () => { close(); creerRecette(); } }, 'Créer une recette'))];
    close = U.sheet('Mes aliments et recettes', body(), { focus: false });
  }

  // ================================================================ Coach IA
  J.coach = d => {
    if (!AI.texteDispo()) { U.sheet('Coach', [h('div', { class: 'note' }, 'Le coach utilise Claude. Il fonctionne quand Cap est ouvert dans l’appli Claude, connecté.')]); return; }
    const prefs = S().prefs;
    const msgs = h('div', { class: 'chat', 'aria-live': 'polite' });
    const q = h('textarea', { id: 'coach-q', rows: '2', placeholder: 'Ex. D’où vient mon objectif de calories ?' });
    const err = h('div', { class: 'err', role: 'alert' });
    let ctl = null;
    const bubble = (role, text) => { const b = h('div', { class: 'bubble ' + role }, text); msgs.appendChild(b); return b; };
    coachHist.forEach(m => bubble(m.role === 'user' ? 'me' : 'ai', m.content));
    const send = h('button', { class: 'btn', type: 'button' }, 'Envoyer');
    const stop = h('button', { class: 'btn secondary', type: 'button', hidden: true, onclick: () => ctl && ctl.abort() }, 'Arrêter');
    send.addEventListener('click', async () => {
      const question = q.value.trim(); if (!question) return;
      q.value = ''; err.textContent = '';
      bubble('me', question);
      const out = bubble('ai', 'Réflexion…');
      ctl = new AbortController(); send.disabled = true; stop.hidden = false;
      try {
        const r = await AI.coach(question, coachHist.slice(-8), contexteCoach(d), { signal: ctl.signal, onText: ({ text }) => { out.textContent = text; } });
        out.textContent = r.text;
        coachHist.push({ role: 'user', content: question }, { role: 'assistant', content: r.text });
      } catch (e) { out.textContent = e.text || ''; if (!e.text) out.remove(); err.textContent = AI.erreur(e); }
      finally { send.disabled = false; stop.hidden = true; }
    });
    const partage = [];
    if (d.corps) partage.push(interrupteur('Partager mes données corps', null, !!prefs.coachCorps, v => { U.savePrefs({ coachCorps: v }); refreshConsent(); }));
    if (d.argent) partage.push(interrupteur('Partager mes données argent', null, !!prefs.coachArgent, v => { U.savePrefs({ coachArgent: v }); refreshConsent(); }));
    const consent = h('div', { class: 'panel flush' }, partage);
    function refreshConsent() { consent.textContent = ''; const p2 = S().prefs; if (d.corps) consent.appendChild(interrupteur('Partager mes données corps', null, !!p2.coachCorps, v => { U.savePrefs({ coachCorps: v }).then(refreshConsent); })); if (d.argent) consent.appendChild(interrupteur('Partager mes données argent', null, !!p2.coachArgent, v => { U.savePrefs({ coachArgent: v }).then(refreshConsent); })); }
    refreshConsent();
    U.sheet('Coach', [h('p', { class: 'foot muted' }, 'Le coach explique tes chiffres ; il ne les calcule pas. Il n’est ni médecin ni conseiller financier.'), consent, msgs, h('label', { class: 'field', for: 'coach-q' }, 'Ta question', q), err, send, stop], { focus: false });
  };
  function contexteCoach(d) {
    const prefs = S().prefs, p = d.p;
    const c = { date: today(), age: p.age, modules: p.domaines };
    if (d.corps && prefs.coachCorps && d.phys && d.phys.ok) {
      const cj = E.cibleJour(d.phys, p.objectifsPerso), b = budget(d, today());
      const tr = E.tendance(S().pesees);
      c.corps = { objectif: p.objectif, poids_depart_kg: p.poids, poids_actuel_kg: tr.dernier ? tr.dernier.poids : null, poids_cible_kg: d.phys.cible, tendance_mesuree_kg_par_semaine: tr.rythme, depense_estimee_kcal: d.phys.tdee, objectif_kcal: cj.kcal, objectif_personnalise: cj.perso, macros_g: cj.macros, rythme_plan_kg_sem: d.phys.rythme, semaines_estimees: d.phys.semaines, statut_faisabilite: d.phys.statut, aujourd_hui: b ? { mange_kcal: b.mange, restant_kcal: b.restant, proteines_g: b.totaux.p } : null, bilan_7_jours: E.bilanSemaine(S().journaux, cj.kcal, S().pesees, today()).message, seances_par_semaine: d.prog && d.prog.ok ? d.prog.seances.length : 0, regles_mineur: d.phys.mineur, methode: d.phys.calcul };
    }
    if (d.argent && prefs.coachArgent && d.fin && d.fin.ok) {
      const f = d.fin;
      c.argent = { revenus_nets_mois: p.revenus, depenses_mois: f.depenses, capacite_epargne_mois: f.capacite, epargne_actuelle: f.actuelle, projet: f.reve.label, cout_projet: Math.round(f.reve.total), echeance: p.reveAnnee, mensualite_requise: Math.round(f.requisMensuel), mois_au_rythme_actuel: f.moisAuRythme ? Math.ceil(f.moisAuRythme) : null, faisabilite: f.faisabilite, etape: f.niveaux.intermediaire.titre, action: f.niveaux.action.texte, revenu_vise_hypothese: f.hypothese ? f.hypothese.revenu : null, methode: f.calcul };
    }
    if (!c.corps && !c.argent) c.note = 'L’utilisateur n’a partagé aucune donnée chiffrée.';
    return c;
  }

  J.ajouter = (k, d) => {
    if (k === 'aliment') return ajouterAliment();
    if (k === 'scan') return J.ecranScan(d || U.derive());
    if (k === 'activite') return ajouterActivite(d || U.derive());
    if (k === 'eau') { const j = journal(jour); j.eauMl += 250; return saveJournal(jour, j).then(() => U.toast('+250 ml'), () => U.toast('Échec, réessaie')); }
  };
  J.budgetDuJour = d => budget(d, today());
  J.contexte = d => contexteCoach(d);
  J.poidsActuel = () => poidsActuel();
  window.CapJournal = J;
})();
