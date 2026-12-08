/* Cap — écran « création » plein écran (fin du questionnaire, programme créé par l'IA).
 * Pourcentage qui roule, médaille entre deux lauriers (vrais chiffres du plan), trois barres qui se remplissent
 * l'une après l'autre, puis coche verte, confettis et bouton « Commencer ».
 * CapCreation.ouvrir(o) :
 *   o.etapes  : libellés des barres (3)
 *   o.badges  : [[grand, petit], …] affichés à tour de rôle dans les lauriers (vrais chiffres, jamais inventés)
 *   o.attente : promesse facultative ; tant qu'elle n'est pas résolue, la dernière barre plafonne à 92 %
 *   o.fin     : [ligne1, ligne2], o.bouton, o.note
 *   o.onFin   : appelé au clic sur le bouton ; o.annulable : affiche une croix (o.onAnnule)
 * Renvoie { fermer, terminer } : terminer() force la fin (utile quand o.attente n'est pas fournie). */
(function () {
  'use strict';
  const reduit = () => document.documentElement.classList.contains('anim-reduites') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  const COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.5l3.6 3.6 7.4-8.2" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // Branche de laurier (gauche) ; la droite est la même en miroir
  const LAURIER = (() => {
    let f = '';
    for (let i = 0; i < 6; i++) {
      const t = i / 5, a = -70 + t * 140, r = 30;
      const x = 34 - Math.cos(a * Math.PI / 180) * r, y = 40 + Math.sin(a * Math.PI / 180) * r;
      const rot = a + 90 - 38;
      f += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="3.8" ry="8.2" transform="rotate(' + rot.toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>';
    }
    return '<svg viewBox="0 0 40 80" aria-hidden="true"><defs><linearGradient id="crL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#8b8f98"/></linearGradient></defs>' +
      '<path d="M30 12 A30 30 0 0 0 30 68" fill="none" stroke="url(#crL)" stroke-width="2.2" stroke-linecap="round" transform="translate(-4 0)"/><g fill="url(#crL)">' + f + '</g></svg>';
  })();

  function ouvrir(o) {
    o = o || {};
    const etapes = (o.etapes || ['Ton profil', 'Ton alimentation', 'Ta routine']).slice(0, 3);
    const badges = (o.badges || []).filter(b => b && b[0]);
    const ecran = el('div', 'cr'); ecran.setAttribute('role', 'dialog'); ecran.setAttribute('aria-modal', 'true'); ecran.setAttribute('aria-label', o.titre || 'Création de ton plan');
    // Pourcentage
    const pct = el('div', 'cr-pct'); pct.setAttribute('role', 'status'); pct.setAttribute('aria-live', 'off');
    const dz = el('span', 'cr-ch'), un = el('span', 'cr-ch'), cent = el('span', 'cr-ch'); cent.hidden = true;
    pct.append(cent, dz, un, el('span', 'cr-sym', '%'));
    // Médaille entre lauriers
    const med = el('div', 'cr-med');
    const lg = el('span', 'cr-lau'), ld = el('span', 'cr-lau d'); lg.innerHTML = LAURIER; ld.innerHTML = LAURIER;
    const txt = el('div', 'cr-medtxt');
    med.append(lg, txt, ld); if (!badges.length) med.hidden = true;
    // Barres
    const barres = etapes.map(t => {
      const lab = el('div', 'cr-lab'); lab.append(el('span', null, t)); const ok = el('i', 'cr-ok'); ok.innerHTML = COCHE; lab.append(ok);
      const piste = el('div', 'cr-piste'), rempl = el('div', 'cr-rempl'); piste.append(rempl);
      const ligne = el('div', 'cr-ligne'); ligne.append(lab, piste);
      return { ligne, rempl, ok, v: 0 };
    });
    const liste = el('div', 'cr-liste'); barres.forEach(b => liste.append(b.ligne));
    const corps = el('div', 'cr-corps'); corps.append(pct, med, liste);
    // Fin
    const fin = el('div', 'cr-fin'); fin.hidden = true;
    const rond = el('div', 'cr-rond'); rond.innerHTML = COCHE;
    const l = o.fin || ['Tout est prêt.', 'Merci pour tes réponses.'];
    const msg = el('p', 'cr-msg'); msg.append(el('span', null, l[0]), el('span', null, l[1] || ''));
    fin.append(rond, msg);
    const bas = el('div', 'cr-bas');
    const btn = el('button', 'cr-btn', o.bouton || 'Commencer'); btn.type = 'button'; btn.disabled = true;
    bas.append(btn, el('p', 'cr-note', o.note || 'Cap ne remplace pas l’avis d’un médecin. En cas de doute sur ta santé, parles-en d’abord à un professionnel.'));
    bas.hidden = true;
    const conf = el('div', 'cr-conf'); conf.setAttribute('aria-hidden', 'true');
    ecran.append(conf, corps, fin, bas);
    let fermerX = null;
    if (o.annulable) { fermerX = el('button', 'cr-x'); fermerX.type = 'button'; fermerX.setAttribute('aria-label', 'Annuler'); fermerX.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; ecran.append(fermerX); }
    document.body.append(ecran);
    requestAnimationFrame(() => ecran.classList.add('on'));

    // Chiffres qui roulent : flou quand ils défilent vite
    let affiche = -1;
    const poser = (n) => {
      n = Math.max(0, Math.min(100, Math.round(n))); if (n === affiche) return;
      const av = affiche; affiche = n;
      cent.hidden = n < 100; if (n >= 100) cent.textContent = '1';
      const d = n >= 100 ? '0' : String(Math.floor(n / 10)), u = String(n % 10);
      if (dz.textContent !== d) { dz.textContent = d; dz.classList.remove('roule'); void dz.offsetWidth; dz.classList.add('roule'); }
      un.textContent = u; un.classList.toggle('vite', av >= 0 && n - av >= 1 && !reduit() && n < 100);
      dz.classList.toggle('zero', n < 10);
      pct.setAttribute('aria-label', n + ' %');
    };
    poser(0);

    // Médaille : un vrai chiffre à la fois
    let ib = 0, tBad = null;
    const badge = () => {
      if (!badges.length) return;
      const b = badges[ib++ % badges.length];
      const n = el('div', 'cr-medin'); n.append(el('b', null, b[0]), el('span', null, b[1] || ''));
      const vieux = txt.firstChild; if (vieux) { vieux.classList.add('part'); setTimeout(() => vieux.remove(), 420); }
      txt.append(n);
    };
    badge(); if (badges.length > 1) tBad = setInterval(badge, 2600);

    // Progression : chaque barre à son tour, avec de petits à-coups (comme un vrai calcul)
    let prete = !o.attente, force = false, raf = 0, t0 = performance.now(), fini = false;
    if (o.attente) Promise.resolve(o.attente).then(() => { prete = true; }, () => { prete = true; });
    const DUREE = reduit() ? 300 : (o.duree || 2300); // par barre
    const courbe = (x) => { const a = Math.min(1, Math.max(0, x)); return a < .5 ? 2 * a * a : 1 - Math.pow(-2 * a + 2, 2) / 2; };
    const marches = (x) => courbe(x) + Math.sin(x * 19) * 0.018 * (1 - x); // légères hésitations
    let iBar = 0, debut = t0;
    const pas = (now) => {
      if (!ecran.isConnected) return;
      const b = barres[iBar];
      let x = (now - debut) / DUREE;
      const derniere = iBar === barres.length - 1;
      if (derniere && !prete && !force) x = Math.min(x, 0.92 + 0.03 * Math.sin(now / 900)); // l'IA travaille encore
      if (force) x = Math.max(x, 1);
      b.v = Math.max(b.v, Math.min(1, Math.max(0, marches(x))));
      b.rempl.style.width = (4 + b.v * 96) + '%';
      if (x >= 1) {
        b.v = 1; b.rempl.style.width = '100%'; b.ok.classList.add('on'); b.ligne.classList.add('fait');
        iBar++; debut = now;
        if (iBar >= barres.length) { poser(100); setTimeout(montrerFin, reduit() ? 0 : 520); return; }
      }
      poser(barres.reduce((s, x2) => s + x2.v, 0) / barres.length * 100);
      raf = requestAnimationFrame(pas);
    };
    setTimeout(() => { raf = requestAnimationFrame(pas); }, reduit() ? 0 : 450);

    function confettis() {
      if (reduit()) return;
      const couleurs = ['#6fd39a', '#f08aa6', '#9b8cf2', '#6aa8f5', '#f2cf6b', '#7fd6e0'];
      for (let i = 0; i < 46; i++) {
        const c = el('i'); const w = 5 + Math.random() * 4;
        c.style.cssText = 'left:' + (Math.random() * 100) + '%;width:' + w + 'px;height:' + (w * 1.8) + 'px;background:' + couleurs[i % couleurs.length] +
          ';animation-delay:' + (Math.random() * 0.9).toFixed(2) + 's;animation-duration:' + (2.6 + Math.random() * 1.8).toFixed(2) + 's;--dx:' + ((Math.random() - .5) * 90).toFixed(0) + 'px;--r:' + ((Math.random() - .5) * 900).toFixed(0) + 'deg';
        conf.append(c);
      }
      setTimeout(() => { conf.textContent = ''; }, 5200);
    }
    function montrerFin() {
      if (fini || !ecran.isConnected) return; fini = true; clearInterval(tBad);
      corps.classList.add('part');
      setTimeout(() => {
        corps.hidden = true; fin.hidden = false; bas.hidden = false;
        if (fermerX) fermerX.hidden = true;
        requestAnimationFrame(() => { fin.classList.add('on'); bas.classList.add('on'); });
        confettis();
        if (window.CapSon) try { window.CapSon.jouer('programme'); } catch (e) { /* son facultatif */ }
        setTimeout(() => { btn.disabled = false; btn.classList.add('pret'); btn.focus({ preventScroll: true }); }, reduit() ? 0 : 900);
      }, reduit() ? 0 : 380);
    }
    const fermer = () => { cancelAnimationFrame(raf); clearInterval(tBad); ecran.classList.remove('on'); ecran.classList.add('sort'); setTimeout(() => ecran.remove(), 420); };
    btn.addEventListener('click', () => { if (o.onFin) o.onFin(); fermer(); });
    if (fermerX) fermerX.addEventListener('click', () => { if (o.onAnnule) o.onAnnule(); fermer(); });
    // Tant que l'utilisateur attend sans attente externe, un toucher accélère
    corps.addEventListener('click', () => { if (!o.attente) force = true; });
    const terminer = () => new Promise(ok => { prete = true; force = true; const t = setInterval(() => { if (fini) { clearInterval(t); ok(); } }, 80); });
    return { fermer, terminer, bouton: btn };
  }
  window.CapCreation = { ouvrir };
})();
