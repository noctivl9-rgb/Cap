/* Cap — avant la séance : « la routine en cartes », inspirée de la vidéo de référence mais à la manière de Cap.
 * Titre, pastille de la semaine (barre en segments : séances faites / prévues), puis un carrousel de grandes cartes,
 * une par exercice : photo de l'humain 3D dans la pose, numéro, séries × répétitions, nom.
 * Le carrousel avance seul toutes les 3 s tant qu'on n'y touche pas.
 * CapRoutine.creer({ se, noms, faites, prevues, onFermer }) → { el, arreter } */
(function () {
  'use strict';
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const FLAMME = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="rt-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8ff6a"/><stop offset="1" stop-color="#3fd28b"/></linearGradient></defs><path d="M12 21.5c4.2 0 6.5-2.8 6.5-6.3 0-4.2-3.2-6.4-4.3-9.7-1 2.2-2.1 3.3-3.7 3.8-.3-1.6-.2-3.2.4-4.8-2.7 2.1-3.9 5.3-3.9 10.7 0 3.5 2.2 6.3 5 6.3z" fill="url(#rt-f)"/></svg>';
  const COURSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="14.5" cy="4.5" r="2.2" fill="currentColor"/><path d="M8 21l3-6 3 2v5M6 11l3-3.5 4 1 2.5 3.5 3 1M11 15l1.4-5.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SEG = 30;

  function creer(o) {
    const se = o.se || {}, ex = se.exercices || [], noms = o.noms || ex.map(e => e.nom);
    const N = window.CapNiveau;
    const racine = el('div', 'rt');
    // Pastille de la semaine
    const prevues = Math.max(1, o.prevues || 1), faites = Math.max(0, o.faites || 0), pct = Math.min(100, Math.round(faites / prevues * 100));
    const barre = el('span', 'rt-seg');
    for (let k = 0; k < SEG; k++) { const i = el('i', (k + .5) / SEG * 100 <= pct ? 'on' : ''); i.style.setProperty('--k', String(200 + k * 24)); barre.append(i); }
    const pastille = el('div', 'rt-pastille'); pastille.setAttribute('role', 'img');
    pastille.setAttribute('aria-label', faites + ' séance' + (faites > 1 ? 's' : '') + ' sur ' + prevues + ' cette semaine');
    const fl = el('span', 'rt-fl'); fl.innerHTML = FLAMME;
    pastille.append(fl, barre, el('b', 'rt-pct', pct + ' %'));
    const sem = el('p', 'rt-sem', 'Cette semaine · ' + faites + ' / ' + prevues + ' séance' + (prevues > 1 ? 's' : ''));
    // Cartes
    const section = el('h2', 'rt-h', 'Au programme'); section.append(el('small', null, ' · ' + ex.length + ' exercice' + (ex.length > 1 ? 's' : '')));
    const piste = el('div', 'rt-piste'); piste.setAttribute('role', 'list'); piste.setAttribute('aria-label', 'Exercices de la séance');
    const cartes = ex.map((e, k) => {
      const c = el('div', 'rt-carte'); c.setAttribute('role', 'listitem');
      const cv = el('canvas', 'rt-img'); cv.setAttribute('aria-hidden', 'true');
      const anim = N ? (N.animPour ? N.animPour(e.id, e.pattern) : N.spritePour(e.id)) : null;
      const vide = el('span', 'rt-vide'); vide.innerHTML = COURSE; vide.setAttribute('aria-hidden', 'true');
      const puce = e.type === 'cardio' ? String(e.reps || '') : (e.series || 1) + ' × ' + (e.reps || '');
      c.append(cv, vide, el('span', 'rt-num', String(k + 1).padStart(2, '0')), el('span', 'rt-puce', puce), el('b', 'rt-nom', noms[k]));
      if (e.muscles || e.groupe) c.append(el('small', 'rt-mus', String(e.muscles || e.groupe)));
      c.setAttribute('aria-label', noms[k] + ', ' + puce.replace('×', 'fois'));
      return { c, cv, anim, vide };
    });
    cartes.forEach(x => piste.append(x.c));
    racine.append(pastille, sem, section, piste);

    // Photos : un seul humain 3D, caché, prend la pose de chaque exercice ; on copie l'image dans la carte
    let h3 = null, stop = false;
    const copier = (x, src) => new Promise(ok => requestAnimationFrame(() => {
      try {
        const r = x.cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
        x.cv.width = Math.round((r.width || 136) * dpr); x.cv.height = Math.round((r.height || 236) * dpr);
        const c = x.cv.getContext('2d'), sw = src.width, sh = src.height, k = Math.min(x.cv.width / sw, x.cv.height / sh) * 0.9;
        c.drawImage(src, (x.cv.width - sw * k) / 2, x.cv.height * 0.15, sw * k, sh * k);
        x.c.classList.add('photo');
      } catch (e) { /* carte sans photo */ }
      ok();
    }));
    async function photos() {
      const aFaire = cartes.filter(x => x.anim);
      if (!aFaire.length || !N) return;
      const H = window.CapHumain3D;
      if (H && H.ok()) {
        const boite = el('div', 'rt-studio'); boite.setAttribute('aria-hidden', 'true'); document.body.append(boite);
        try {
          const av = N.avatar ? N.avatar() : {};
          h3 = H.creer(Object.assign({ exo: aFaire[0].anim, auto: true }, av, { peau: [0.9, 0.91, 0.94] })); // statue claire, comme une photo de studio
          boite.append(h3.el);
          await h3.pret;
          for (const x of aFaire) {
            if (stop) break;
            h3.changer(x.anim);
            await new Promise(r => setTimeout(r, 650));
            await copier(x, h3.el);
          }
        } catch (e) { /* pas de 3D : cartes sans photo */ }
        if (h3) h3.arreter(); boite.remove(); h3 = null;
        return;
      }
      // Sans WebGL : première image des planches existantes
      aFaire.forEach(x => { const im = new Image(); im.onload = () => { const t = document.createElement('canvas'); t.width = t.height = 340; t.getContext('2d').drawImage(im, 0, 0, 340, 340, 0, 0, 340, 340); copier(x, t); }; im.src = 'img/exos/' + x.anim + '.webp'; });
    }
    setTimeout(photos, 120);

    // Le carrousel avance seul, jusqu'au premier contact
    let auto = null, iAuto = 0;
    const lancer = () => {
      if (reduit() || cartes.length < 3) return;
      auto = setInterval(() => {
        if (!piste.isConnected) { clearInterval(auto); return; }
        iAuto = (iAuto + 1) % cartes.length;
        piste.scrollTo({ left: cartes[iAuto].c.offsetLeft - piste.offsetLeft - 20, behavior: 'smooth' });
      }, 3000);
    };
    ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach(t => piste.addEventListener(t, () => { clearInterval(auto); auto = null; }, { passive: true }));
    setTimeout(lancer, 1600);
    const arreter = () => { stop = true; clearInterval(auto); if (h3) { try { h3.arreter(); } catch (e) { /* déjà arrêté */ } } };
    return { el: racine, arreter };
  }
  window.CapRoutine = { creer };
})();
