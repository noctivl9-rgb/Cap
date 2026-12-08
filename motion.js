/* Cap — moteur de ressorts partagé (animations façon iOS).
 * Recréé d'après « Motion Studies » (designbookmark.com/motion) : un ressort = raideur + amortissement,
 * mêmes réglages (css/poids.css, variables --ressort-*), une seule boucle requestAnimationFrame
 * avec 4 sous-pas, minuteurs en temps réel. La boucle s'arrête quand plus aucun composant n'est affiché. */
(function () {
  'use strict';
  const reduit = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEF = {
    suivi: '900 50', pose: '280 22', doux: '260 24', pop: '520 16', fondu: '420 32',
    mot: '420 26', largeur: '320 30', roule: '260 24', choc: '600 14', bouge: '500 16',
    courbe: '200 17', valeur: '160 22', pilule: '380 30', segment: '300 20', legende: '300 26'
  };
  const lire = nom => {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--ressort-' + nom).trim() || DEF[nom] || '400 30';
    return v.split(/\s+/).map(Number);
  };
  // Ressort : position x, vitesse v, cible t ; amortissement critique si l'utilisateur réduit les animations
  function ressort(nom, x) {
    const [k, c] = lire(nom);
    return { x: x || 0, v: 0, t: x || 0, k, c: reduit() ? 2 * Math.sqrt(k) : c };
  }
  const pas = (s, dt) => { const a = -s.k * (s.x - s.t) - s.c * s.v; s.v += a * dt; s.x += s.v * dt; };
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));

  const minuteurs = [], comps = new Set();
  let tourne = false, avant = 0;
  const apres = (sec, fn) => { const m = { t: reduit() ? 0 : sec, fn }; minuteurs.push(m); demarrer(); return m; };
  const annuler = m => { const i = minuteurs.indexOf(m); if (i > -1) minuteurs.splice(i, 1); };

  function boucle(now) {
    const reel = Math.min((now - avant) / 1000, 0.5), dt = Math.min(reel, 1 / 30); avant = now;
    // minuteurs en temps réel (même si le téléphone ralentit l'affichage) ; ressorts en pas bornés pour rester stables
    for (let i = minuteurs.length - 1; i >= 0; i--) if ((minuteurs[i].t -= reel) <= 0) minuteurs.splice(i, 1)[0].fn();
    comps.forEach(c => { if (c.el && !c.el.isConnected) comps.delete(c); });
    for (let k = 0; k < 4; k++) comps.forEach(c => c.frame(dt / 4));
    comps.forEach(c => c.render());
    if (comps.size || minuteurs.length) requestAnimationFrame(boucle); else tourne = false;
  }
  function demarrer() { if (tourne) return; tourne = true; avant = performance.now(); requestAnimationFrame(boucle); }
  // Composant : { el (retiré automatiquement quand il quitte la page), frame(dt), render() }
  function inscrire(c) { comps.add(c); demarrer(); return () => comps.delete(c); }

  // « Thinking text » (d'après Kokonut UI, licence MIT) : phrases qui se succèdent avec un reflet qui passe
  function texteReflexion(textes, cls) {
    const el = document.createElement('b');
    el.className = 'mo-reflet' + (cls ? ' ' + cls : '');
    el.setAttribute('aria-live', 'polite');
    const span = document.createElement('span');
    el.appendChild(span);
    const C = ressort('legende', 1);
    let i = 0;
    span.textContent = textes[0];
    const suivant = () => {
      if (!el.isConnected && i > 0) return;
      C.t = 0;
      apres(0.16, () => { i = (i + 1) % textes.length; span.textContent = textes[i]; C.x = -0.4; C.t = 1; });
      apres(1.8, suivant);
    };
    apres(1.8, suivant);
    inscrire({ el, frame: dt => pas(C, dt), render() {
      const c = C.x, o = borne(c, 0, 1);
      span.style.opacity = o.toFixed(3);
      span.style.transform = 'translateY(' + (c < 0 ? -c * 8 : (1 - o) * -5).toFixed(2) + 'px)';
      span.style.filter = 'blur(' + ((1 - o) * 4).toFixed(2) + 'px)';
    } });
    return el;
  }

  window.CapMotion = { ressort, pas, borne, apres, annuler, inscrire, reduit, texteReflexion };
})();
