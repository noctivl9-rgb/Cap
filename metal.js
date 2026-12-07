/* Cap — effet métal (d'après le modèle « Pro » de useprocess.xyz) : les reflets des titres chromés et l'éclat qui
 * fait le tour des boutons suivent l'inclinaison du téléphone (ou le doigt, ou la souris) et dérivent doucement
 * tout seuls sinon. Une seule variable (--mx, de 0 à 1) posée sur la page, lue par css/metal.css.
 * Rien ne bouge si « Réduire les animations » est actif ; la boucle s'arrête quand l'appli est en arrière-plan. */
(function () {
  'use strict';
  const racine = document.documentElement;
  const reduit = () => racine.classList.contains('anim-reduites') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let cible = 0, actuel = 0, inclinaison = null, dernierGeste = 0, raf = 0, avant = 0, t0 = performance.now();

  // Inclinaison : gamma (gauche/droite, ±45°) ramené à ±0,5. Sur iPhone, le navigateur demande une autorisation :
  // elle n'est jamais demandée ici, l'effet suit alors le doigt et dérive tout seul.
  window.addEventListener('deviceorientation', e => { if (e.gamma !== null && e.gamma !== undefined) inclinaison = Math.max(-0.5, Math.min(0.5, e.gamma / 90)); }, { passive: true });
  const geste = x => { cible = x / Math.max(1, innerWidth) - 0.5; dernierGeste = performance.now(); };
  window.addEventListener('pointermove', e => geste(e.clientX), { passive: true });
  window.addEventListener('pointerdown', e => geste(e.clientX), { passive: true });

  function image(now) {
    raf = 0;
    if (document.hidden) return;
    if (reduit()) { racine.style.setProperty('--mx', '0.35'); return; }
    raf = requestAnimationFrame(image);
    if (now - avant < 33) return; // 30 images/s suffisent pour un reflet, et ménagent la batterie
    avant = now;
    const t = (now - t0) / 1000;
    const derive = 0.32 * Math.sin(t / 3.1) + 0.1 * Math.sin(t / 1.7);
    const recent = now - dernierGeste < 2500;
    const but = inclinaison !== null ? inclinaison * 1.4 + derive * 0.4 : recent ? cible * 1.2 + derive * 0.3 : derive;
    actuel += (but - actuel) * 0.07;
    racine.style.setProperty('--mx', (0.5 + actuel).toFixed(4));
  }
  const lancer = () => { if (!raf) raf = requestAnimationFrame(image); };
  document.addEventListener('visibilitychange', lancer);
  lancer();
})();
