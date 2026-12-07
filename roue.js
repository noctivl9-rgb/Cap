/* Cap — roue de sélection façon iOS (âge, etc.) : défilement aimanté, le nombre du centre est net et grand,
 * les voisins rapetissent, s'estompent et se floutent. Clavier : flèches haut/bas, Début/Fin. */
(function () {
  'use strict';
  const H = 52; // hauteur d'une ligne (px), identique au CSS (.roue-n)
  function creer(o) {
    const min = o.min, max = o.max, pas = o.pas || 1;
    let val = o.value !== undefined && o.value !== null ? o.value : o.start;
    let touche = o.value !== undefined && o.value !== null, actif = false, raf = 0, fin = 0, envoye = touche ? val : null;
    const el = document.createElement('div');
    el.className = 'roue' + (touche ? '' : ' vierge');
    const liste = document.createElement('div');
    liste.className = 'roue-liste';
    liste.tabIndex = 0;
    liste.setAttribute('role', 'slider');
    liste.setAttribute('aria-label', o.label || o.unit || 'Valeur');
    liste.setAttribute('aria-valuemin', min);
    liste.setAttribute('aria-valuemax', max);
    const items = [];
    for (let v = min; v <= max; v += pas) {
      const s = document.createElement('span');
      s.className = 'roue-n';
      s.textContent = String(v);
      s.addEventListener('click', () => { actif = true; aller(v, true); });
      items.push(s);
      liste.appendChild(s);
    }
    const unite = document.createElement('span');
    unite.className = 'roue-u';
    unite.textContent = o.unit || '';
    el.append(liste, unite);

    const idx = v => Math.round((v - min) / pas);
    const aller = (v, lisse) => liste.scrollTo({ top: idx(v) * H, behavior: lisse && !reduit() ? 'smooth' : 'auto' });
    const reduit = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const aria = () => { liste.setAttribute('aria-valuenow', val); liste.setAttribute('aria-valuetext', val + ' ' + (o.unit || '')); };

    function peindre() {
      const c = liste.scrollTop / H;
      for (let i = 0; i < items.length; i++) {
        const d = i - c, a = Math.abs(d), it = items[i];
        if (a > 3.6) { if (it.style.opacity !== '0') it.style.opacity = '0'; continue; }
        it.style.opacity = Math.max(0, 1 - a * 0.3).toFixed(3);
        it.style.transform = 'scale(' + (1 - Math.min(a, 3) * 0.17).toFixed(3) + ') rotateX(' + (-d * 16).toFixed(1) + 'deg)';
        it.style.filter = a > 0.4 ? 'blur(' + Math.min(a * 0.7, 2.4).toFixed(2) + 'px)' : 'none';
        it.classList.toggle('on', a < 0.5);
      }
    }
    function fixer() {
      const v = Math.max(min, Math.min(max, min + Math.round(liste.scrollTop / H) * pas));
      if (!actif) return;
      const change = v !== envoye;
      envoye = v; val = v; touche = true; el.classList.remove('vierge'); aria();
      if (change && o.onChange) o.onChange(v);
    }
    liste.addEventListener('scroll', () => {
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; peindre(); });
      clearTimeout(fin); fin = setTimeout(fixer, 110);
    }, { passive: true });
    ['pointerdown', 'wheel', 'touchstart'].forEach(t => liste.addEventListener(t, () => { actif = true; }, { passive: true }));
    liste.addEventListener('keydown', e => {
      const k = { ArrowUp: -pas, ArrowDown: pas, PageUp: -10 * pas, PageDown: 10 * pas }[e.key];
      if (k === undefined && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault(); actif = true;
      const v = e.key === 'Home' ? min : e.key === 'End' ? max : Math.max(min, Math.min(max, val + k));
      val = v; aller(v, false); peindre(); clearTimeout(fin); fin = setTimeout(fixer, 160);
    });
    aria();
    // positionnée dès que la roue est dans la page
    requestAnimationFrame(() => { aller(val, false); peindre(); });
    return { el, isTouched: () => touche, valeur: () => val };
  }
  window.CapRoue = { creer };
})();
